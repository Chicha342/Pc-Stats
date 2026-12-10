//! Reports (any range), the yearly calendar heatmap and the day timeline.

use std::collections::HashMap;

use anyhow::Result;
use chrono::{Datelike, NaiveDate, TimeZone};
use rusqlite::{params, Connection};
use serde::Serialize;

use super::apps::{DayPoint, DayRange};
use super::games::{self, GameRow};
use super::music::{self, ArtistRow, TrackRow};
use super::queries::{CategoryUsage, LiveSession};
use super::sites::{self, SiteRow};
use crate::core::time;

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RankedApp {
    pub id: i64,
    pub name: String,
    pub category: Option<String>,
    pub color: Option<String>,
    pub has_icon: bool,
    pub ms: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LongestSession {
    pub app: RankedApp,
    pub start_ms: i64,
    pub ms: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub from: String,
    pub to: String,
    pub days: i64,
    pub total_ms: i64,
    /// Same-length range right before this one.
    pub prev_total_ms: i64,
    pub active_days: i64,
    pub daily: Vec<DayPoint>,
    pub by_hour: Vec<i64>,
    /// Average ms per weekday (Mon..Sun) over the range.
    pub by_weekday: Vec<i64>,
    pub categories: Vec<CategoryUsage>,
    pub top_apps: Vec<RankedApp>,
    pub distinct_apps: i64,
    pub busiest_day: Option<DayPoint>,
    pub longest_session: Option<LongestSession>,
    pub peak_hour: Option<u32>,
    /// Time between 00:00 and 05:00.
    pub night_ms: i64,
    pub unlocks: i64,
    /// Longest run of consecutive days with at least 30 min.
    pub longest_streak: i64,
    /// Best calendar month ("YYYY-MM", ms) for ranges over two months.
    pub top_month: Option<(String, i64)>,
    pub games_ms: i64,
    pub game_plays: i64,
    pub top_game: Option<GameRow>,
    pub sites_ms: i64,
    pub top_site: Option<SiteRow>,
    pub music_ms: i64,
    pub music_plays: i64,
    pub top_track: Option<TrackRow>,
    pub top_artist: Option<ArtistRow>,
}

const STREAK_MIN_MS: i64 = 30 * 60_000;

pub fn report<Tz: TimeZone>(conn: &Connection, tz: &Tz, range: &DayRange, live: Option<LiveSession>) -> Result<Report> {
    let (from, to) = range.dates()?;
    let days = (to - from).num_days() + 1;
    let (from_ms, _) = time::day_bounds(tz, from);
    let (_, to_ms) = time::day_bounds(tz, to);

    // Per-day, per-app totals (+ live part).
    let mut per_day: HashMap<NaiveDate, i64> = HashMap::new();
    let mut per_app: HashMap<i64, i64> = HashMap::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT d.day, d.app_id, d.ms FROM daily_app d JOIN apps a ON a.id = d.app_id
             WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0",
        )?;
        for row in st.query_map(params![range.from, range.to], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?)))? {
            let (d, app, ms) = row?;
            *per_day.entry(NaiveDate::parse_from_str(&d, "%Y-%m-%d")?).or_default() += ms;
            *per_app.entry(app).or_default() += ms;
        }
    }
    let mut by_hour = vec![0i64; 24];
    {
        let mut st = conn.prepare_cached("SELECT hour, SUM(ms) FROM daily_hour WHERE day BETWEEN ?1 AND ?2 GROUP BY hour")?;
        for row in st.query_map(params![range.from, range.to], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
            let (h, ms) = row?;
            by_hour[h as usize] = ms;
        }
    }
    if let Some(l) = live {
        for b in time::split_by_hour(tz, l.start.max(from_ms), l.last_seen.min(to_ms)) {
            *per_day.entry(b.day).or_default() += b.ms;
            *per_app.entry(l.app_id).or_default() += b.ms;
            by_hour[b.hour as usize] += b.ms;
        }
    }

    // App metadata for the apps that matter.
    let mut apps: Vec<RankedApp> = Vec::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT a.id, COALESCE(a.alias, a.display_name), c.key, c.color, a.icon IS NOT NULL
             FROM apps a LEFT JOIN categories c ON c.id = a.category_id WHERE a.id = ?1 AND a.ignored = 0",
        )?;
        for (&id, &ms) in &per_app {
            let mut rows = st.query_map([id], |r| {
                Ok(RankedApp { id: r.get(0)?, name: r.get(1)?, category: r.get(2)?, color: r.get(3)?, has_icon: r.get(4)?, ms })
            })?;
            if let Some(a) = rows.next() {
                apps.push(a?);
            }
        }
    }
    apps.sort_by(|a, b| b.ms.cmp(&a.ms));
    let total_ms: i64 = apps.iter().map(|a| a.ms).sum();

    // Categories
    let colors: HashMap<String, String> = {
        let mut st = conn.prepare_cached("SELECT key, color FROM categories")?;
        let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        rows.collect::<Result<_, _>>()?
    };
    let mut cat: HashMap<String, i64> = HashMap::new();
    for a in &apps {
        *cat.entry(a.category.clone().unwrap_or_else(|| "other".into())).or_default() += a.ms;
    }
    let mut categories: Vec<CategoryUsage> = cat
        .into_iter()
        .map(|(key, ms)| CategoryUsage { color: colors.get(&key).cloned().unwrap_or_else(|| "#8a93a6".into()), key, ms })
        .collect();
    categories.sort_by(|a, b| b.ms.cmp(&a.ms));

    // Daily series, weekday averages, busiest day, streaks, months.
    let all_days: Vec<NaiveDate> = from.iter_days().take_while(|d| *d <= to).collect();
    let daily: Vec<DayPoint> =
        all_days.iter().map(|d| DayPoint { day: time::day_key(*d), ms: *per_day.get(d).unwrap_or(&0) }).collect();
    let mut wd_sum = [0i64; 7];
    let mut wd_n = [0i64; 7];
    let (mut streak, mut longest_streak) = (0i64, 0i64);
    let mut months: HashMap<String, i64> = HashMap::new();
    for (d, p) in all_days.iter().zip(&daily) {
        let w = d.weekday().num_days_from_monday() as usize;
        wd_sum[w] += p.ms;
        wd_n[w] += 1;
        streak = if p.ms >= STREAK_MIN_MS { streak + 1 } else { 0 };
        longest_streak = longest_streak.max(streak);
        *months.entry(format!("{:04}-{:02}", d.year(), d.month())).or_default() += p.ms;
    }
    let by_weekday = (0..7).map(|i| if wd_n[i] > 0 { wd_sum[i] / wd_n[i] } else { 0 }).collect();
    let busiest_day = daily.iter().filter(|p| p.ms > 0).max_by_key(|p| p.ms).map(|p| DayPoint { day: p.day.clone(), ms: p.ms });
    let top_month = if days > 60 { months.into_iter().filter(|m| m.1 > 0).max_by_key(|m| m.1) } else { None };
    let peak_hour = by_hour.iter().enumerate().filter(|(_, ms)| **ms > 0).max_by_key(|(_, ms)| **ms).map(|(h, _)| h as u32);
    let night_ms = by_hour[..5].iter().sum();

    // Previous period of the same length.
    let prev_from = from - chrono::Duration::days(days);
    let prev_to = from.pred_opt().unwrap();
    let prev_total_ms: i64 = conn.query_row(
        "SELECT COALESCE(SUM(d.ms), 0) FROM daily_app d JOIN apps a ON a.id = d.app_id
         WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0",
        params![time::day_key(prev_from), time::day_key(prev_to)],
        |r| r.get(0),
    )?;

    // Longest single session.
    let longest_session = conn
        .query_row(
            "SELECT s.app_id, s.start_ms, MIN(s.end_ms, ?2) - MAX(s.start_ms, ?1) AS len
             FROM sessions s JOIN apps a ON a.id = s.app_id
             WHERE s.closed = 1 AND a.ignored = 0 AND s.end_ms > ?1 AND s.start_ms < ?2
             ORDER BY len DESC LIMIT 1",
            params![from_ms, to_ms],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?)),
        )
        .ok()
        .and_then(|(app_id, start, ms)| {
            let meta = conn
                .query_row(
                    "SELECT a.id, COALESCE(a.alias, a.display_name), c.key, c.color, a.icon IS NOT NULL
                     FROM apps a LEFT JOIN categories c ON c.id = a.category_id WHERE a.id = ?1",
                    [app_id],
                    |r| Ok(RankedApp { id: r.get(0)?, name: r.get(1)?, category: r.get(2)?, color: r.get(3)?, has_icon: r.get(4)?, ms }),
                )
                .ok()?;
            Some(LongestSession { app: meta, start_ms: start, ms })
        });

    let unlocks: i64 = conn.query_row(
        "SELECT COUNT(*) FROM system_events WHERE kind = 'unlock' AND ts_ms >= ?1 AND ts_ms < ?2",
        params![from_ms, to_ms],
        |r| r.get(0),
    )?;

    let g = games::summary(conn, tz, range, live)?;
    let s = sites::summary(conn, tz, range)?;
    let m = music::summary(conn, range, None)?;

    let distinct_apps = apps.len() as i64;
    apps.truncate(10);
    Ok(Report {
        from: range.from.clone(),
        to: range.to.clone(),
        days,
        total_ms,
        prev_total_ms,
        active_days: daily.iter().filter(|p| p.ms > 0).count() as i64,
        daily,
        by_hour,
        by_weekday,
        categories,
        top_apps: apps,
        distinct_apps,
        busiest_day,
        longest_session,
        peak_hour,
        night_ms,
        unlocks,
        longest_streak,
        top_month,
        games_ms: g.total_ms,
        game_plays: g.plays,
        top_game: g.games.into_iter().next(),
        sites_ms: s.total_ms,
        top_site: s.sites.into_iter().next(),
        music_ms: m.total_ms,
        music_plays: m.plays,
        top_track: m.tracks.into_iter().next(),
        top_artist: m.artists.into_iter().next(),
    })
}

/// Daily screen time for a calendar year (heatmap).
pub fn calendar(conn: &Connection, year: i32) -> Result<Vec<DayPoint>> {
    let mut st = conn.prepare_cached(
        "SELECT d.day, SUM(d.ms) FROM daily_app d JOIN apps a ON a.id = d.app_id
         WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0 GROUP BY d.day ORDER BY d.day",
    )?;
    let rows = st.query_map(params![format!("{year:04}-01-01"), format!("{year:04}-12-31")], |r| {
        Ok(DayPoint { day: r.get(0)?, ms: r.get(1)? })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Years that have any data (for the calendar's year switcher).
pub fn years(conn: &Connection) -> Result<Vec<i32>> {
    let mut st = conn.prepare_cached("SELECT DISTINCT substr(day, 1, 4) FROM daily_app ORDER BY 1")?;
    let rows = st.query_map([], |r| r.get::<_, String>(0))?;
    let mut out: Vec<i32> = rows.filter_map(|r| r.ok()?.parse().ok()).collect();
    out.dedup();
    Ok(out)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Segment {
    pub id: i64,
    pub name: String,
    pub detail: Option<String>,
    pub color: String,
    pub start: i64,
    pub end: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Timeline {
    pub day: String,
    pub start_ms: i64,
    pub end_ms: i64,
    /// Apps that are not games.
    pub apps: Vec<Segment>,
    pub games: Vec<Segment>,
    pub sites: Vec<Segment>,
    pub music: Vec<Segment>,
    /// Apps tracked in the background (process running).
    pub background: Vec<Segment>,
    /// Away from keyboard (no input longer than the AFK threshold).
    pub afk: Vec<Segment>,
    pub afk_ms: i64,
    /// lock / unlock / sleep / resume / boot markers.
    pub events: Vec<(i64, String)>,
}

pub fn timeline<Tz: TimeZone>(conn: &Connection, tz: &Tz, day: &str, live: Option<LiveSession>) -> Result<Timeline> {
    let d = NaiveDate::parse_from_str(day, "%Y-%m-%d")?;
    let (s_ms, e_ms) = time::day_bounds(tz, d);
    let clip = |a: i64, b: i64| (a.max(s_ms), b.min(e_ms));

    let mut apps = Vec::new();
    let mut game_ids = std::collections::HashSet::new();
    {
        let mut st = conn.prepare_cached("SELECT id FROM apps WHERE is_game IN (1, 2)")?;
        for id in st.query_map([], |r| r.get::<_, i64>(0))? {
            game_ids.insert(id?);
        }
    }
    {
        let mut st = conn.prepare_cached(
            "SELECT a.id, COALESCE(a.alias, a.display_name), s.title, COALESCE(c.color, '#8a93a6'), s.start_ms, s.end_ms
             FROM sessions s JOIN apps a ON a.id = s.app_id LEFT JOIN categories c ON c.id = a.category_id
             WHERE a.ignored = 0 AND s.closed = 1 AND s.end_ms > ?1 AND s.start_ms < ?2 ORDER BY s.start_ms",
        )?;
        for row in st.query_map(params![s_ms, e_ms], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?, r.get::<_, String>(3)?, r.get::<_, i64>(4)?, r.get::<_, i64>(5)?))
        })? {
            let (id, name, title, color, a, b) = row?;
            let (start, end) = clip(a, b);
            apps.push(Segment { id, name, detail: title, color, start, end });
        }
    }
    if let Some(l) = live.filter(|l| l.last_seen > s_ms && l.start < e_ms) {
        if let Ok((name, color)) = conn.query_row(
            "SELECT COALESCE(a.alias, a.display_name), COALESCE(c.color, '#8a93a6') FROM apps a
             LEFT JOIN categories c ON c.id = a.category_id WHERE a.id = ?1 AND a.ignored = 0",
            [l.app_id],
            |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
        ) {
            let (start, end) = clip(l.start, l.last_seen);
            apps.push(Segment { id: l.app_id, name, detail: None, color, start, end });
        }
    }

    let mut sites = Vec::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT s.id, COALESCE(s.alias, s.domain), COALESCE(c.color, '#8a93a6'), ss.start_ms, ss.end_ms
             FROM site_sessions ss JOIN sites s ON s.id = ss.site_id LEFT JOIN categories c ON c.id = s.category_id
             WHERE s.ignored = 0 AND ss.end_ms > ?1 AND ss.start_ms < ?2 ORDER BY ss.start_ms",
        )?;
        for row in st.query_map(params![s_ms, e_ms], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?, r.get::<_, i64>(4)?))
        })? {
            let (id, name, color, a, b) = row?;
            let (start, end) = clip(a, b);
            sites.push(Segment { id, name, detail: None, color, start, end });
        }
    }

    let mut music = Vec::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT t.id, t.title, t.artist, p.start_ms, p.end_ms FROM plays p JOIN tracks t ON t.id = p.track_id
             WHERE p.end_ms > ?1 AND p.start_ms < ?2 ORDER BY p.start_ms",
        )?;
        for row in st.query_map(params![s_ms, e_ms], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, i64>(3)?, r.get::<_, i64>(4)?))
        })? {
            let (id, title, artist, a, b) = row?;
            let (start, end) = clip(a, b);
            music.push(Segment { id, name: title, detail: Some(artist).filter(|a| !a.is_empty()), color: "#c04cf0".into(), start, end });
        }
    }

    let mut background = Vec::new();
    {
        let mut names: std::collections::HashMap<i64, (String, String)> = std::collections::HashMap::new();
        for (id, start, end) in super::background::bg_segments(conn, s_ms, e_ms)? {
            if !names.contains_key(&id) {
                let meta = conn.query_row(
                    "SELECT COALESCE(a.alias, a.display_name), COALESCE(c.color, '#8a93a6') FROM apps a
                     LEFT JOIN categories c ON c.id = a.category_id WHERE a.id = ?1",
                    [id],
                    |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
                )?;
                names.insert(id, meta);
            }
            let (name, color) = names[&id].clone();
            background.push(Segment { id, name, detail: None, color, start, end });
        }
    }
    let afk: Vec<Segment> = super::background::afk_segments(conn, s_ms, e_ms)?
        .into_iter()
        .map(|(start, end)| Segment { id: 0, name: String::new(), detail: None, color: "#8a93a6".into(), start, end })
        .collect();
    let afk_ms = afk.iter().map(|a| a.end - a.start).sum();

    let events = {
        let mut st = conn.prepare_cached(
            "SELECT ts_ms, kind FROM system_events WHERE ts_ms >= ?1 AND ts_ms < ?2 AND kind IN ('lock','unlock','sleep','resume','boot') ORDER BY ts_ms",
        )?;
        let rows = st.query_map(params![s_ms, e_ms], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?;
        rows.collect::<Result<Vec<_>, _>>()?
    };

    // Merge touching segments of the same item (keeps the DOM small).
    fn merge(v: Vec<Segment>) -> Vec<Segment> {
        let mut out: Vec<Segment> = Vec::with_capacity(v.len());
        for s in v {
            match out.last_mut() {
                Some(l) if l.id == s.id && s.start - l.end <= 2_000 => l.end = l.end.max(s.end),
                _ => out.push(s),
            }
        }
        out
    }
    let (games, apps): (Vec<Segment>, Vec<Segment>) = apps.into_iter().partition(|s| game_ids.contains(&s.id));
    Ok(Timeline {
        day: day.to_string(),
        start_ms: s_ms,
        end_ms: e_ms,
        games: merge(games),
        apps: merge(apps),
        sites: merge(sites),
        music: merge(music),
        background: merge(background),
        afk,
        afk_ms,
        events,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{demo, store};
    use chrono::FixedOffset;

    #[test]
    fn report_on_demo_year_is_consistent() {
        let tz = FixedOffset::east_opt(2 * 3600).unwrap();
        let now = tz.with_ymd_and_hms(2026, 12, 10, 18, 0, 0).unwrap().timestamp_millis();
        let mut c = crate::db::open_in_memory().unwrap();
        demo::generate(&mut c, &tz, now, 365, demo::DEMO_SEED).unwrap();
        let r = report(&c, &tz, &DayRange { from: "2026-01-01".into(), to: "2026-12-31".into() }, None).unwrap();
        assert_eq!(r.days, 365);
        assert_eq!(r.daily.len(), 365);
        assert_eq!(r.daily.iter().map(|d| d.ms).sum::<i64>(), r.total_ms);
        assert_eq!(r.by_hour.iter().sum::<i64>(), r.total_ms);
        assert_eq!(r.categories.iter().map(|c| c.ms).sum::<i64>(), r.total_ms);
        assert!(r.longest_streak > 30, "streak {}", r.longest_streak);
        assert!(r.top_month.is_some() && r.top_game.is_some() && r.top_site.is_some() && r.top_track.is_some());
        assert!(r.longest_session.as_ref().unwrap().ms > 60 * 60_000);
        assert!(r.top_apps.len() == 10 && r.distinct_apps > 10);

        let cal = calendar(&c, 2026).unwrap();
        assert!(cal.len() > 300);
        assert_eq!(years(&c).unwrap(), vec![2025, 2026]);
    }

    #[test]
    fn timeline_clips_to_the_day() {
        let tz = FixedOffset::east_opt(0).unwrap();
        let at = |d: u32, h: u32| tz.with_ymd_and_hms(2026, 4, d, h, 0, 0).unwrap().timestamp_millis();
        let mut c = crate::db::open_in_memory().unwrap();
        let app = store::ensure_app(&c, r"C:\x\code.exe", || "Code".into(), 0).unwrap();
        let id = store::open_session(&c, app, at(1, 23), Some("main.rs")).unwrap();
        store::close_session(&mut c, &tz, id, at(2, 1)).unwrap();
        let t = timeline(&c, &tz, "2026-04-02", None).unwrap();
        assert_eq!(t.apps.len(), 1);
        assert_eq!((t.apps[0].start, t.apps[0].end), (at(2, 0), at(2, 1)));
        assert_eq!(t.apps[0].detail.as_deref(), Some("main.rs"));
        let live = LiveSession { app_id: app, start: at(2, 1), last_seen: at(2, 2) };
        let t = timeline(&c, &tz, "2026-04-02", Some(live)).unwrap();
        assert_eq!(t.apps.len(), 1, "touching live segment merges");
        assert_eq!(t.apps[0].end, at(2, 2));
    }
}
