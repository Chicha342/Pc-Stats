//! Read path for the UI. Aggregates + the live (not yet closed) session.

use anyhow::Result;
use chrono::{NaiveDate, TimeZone};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::collections::HashMap;

use crate::core::time;

/// The session currently being tracked (not yet in the aggregates).
#[derive(Debug, Clone, Copy)]
pub struct LiveSession {
    pub app_id: i64,
    pub start: i64,
    pub last_seen: i64,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AppUsage {
    pub id: i64,
    pub name: String,
    pub exe_name: String,
    pub category: Option<String>,
    pub color: Option<String>,
    pub ms: i64,
    pub sessions: i64,
    pub has_icon: bool,
    pub is_game: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub top_game: Option<AppUsage>,
    pub top_site: Option<TopSite>,
    pub top_track: Option<super::music::TrackRow>,
    pub day: String,
    pub total_ms: i64,
    pub yesterday_ms: i64,
    pub by_hour: Vec<i64>,
    pub yesterday_by_hour: Vec<i64>,
    pub top_apps: Vec<AppUsage>,
    pub categories: Vec<CategoryUsage>,
    pub unlocks: i64,
    /// Time away from the keyboard today.
    pub afk_ms: i64,
    pub live_app_id: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopSite {
    pub name: String,
    pub ms: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryUsage {
    pub key: String,
    pub color: String,
    pub ms: i64,
}

fn hours(conn: &Connection, day: &str) -> Result<Vec<i64>> {
    let mut v = vec![0i64; 24];
    let mut st = conn.prepare_cached("SELECT hour, ms FROM daily_hour WHERE day = ?1")?;
    for row in st.query_map([day], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
        let (h, ms) = row?;
        v[h as usize] = ms;
    }
    Ok(v)
}

fn apps_for_day(conn: &Connection, day: &str) -> Result<Vec<AppUsage>> {
    let mut st = conn.prepare_cached(
        "SELECT a.id, COALESCE(a.alias, a.display_name), a.exe_name, c.key, c.color, d.ms, d.sessions, a.icon IS NOT NULL, a.is_game IN (1, 2)
         FROM daily_app d
         JOIN apps a ON a.id = d.app_id
         LEFT JOIN categories c ON c.id = a.category_id
         WHERE d.day = ?1 AND a.ignored = 0",
    )?;
    let rows = st.query_map([day], |r| {
        Ok(AppUsage {
            id: r.get(0)?,
            name: r.get(1)?,
            exe_name: r.get(2)?,
            category: r.get(3)?,
            color: r.get(4)?,
            ms: r.get(5)?,
            sessions: r.get(6)?,
            has_icon: r.get(7)?,
            is_game: r.get(8)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn app_meta(conn: &Connection, id: i64) -> Result<AppUsage> {
    Ok(conn.query_row(
        "SELECT a.id, COALESCE(a.alias, a.display_name), a.exe_name, c.key, c.color, a.icon IS NOT NULL, a.is_game IN (1, 2)
         FROM apps a LEFT JOIN categories c ON c.id = a.category_id WHERE a.id = ?1",
        [id],
        |r| {
            Ok(AppUsage {
                id: r.get(0)?,
                name: r.get(1)?,
                exe_name: r.get(2)?,
                category: r.get(3)?,
                color: r.get(4)?,
                ms: 0,
                sessions: 0,
                has_icon: r.get(5)?,
                is_game: r.get(6)?,
            })
        },
    )?)
}

pub fn overview<Tz: TimeZone>(conn: &Connection, tz: &Tz, now: i64, live: Option<LiveSession>) -> Result<Overview> {
    let today: NaiveDate = time::local_day(tz, now);
    let yesterday = today.pred_opt().unwrap();
    let (tk, yk) = (time::day_key(today), time::day_key(yesterday));

    let mut by_hour = hours(conn, &tk)?;
    let mut apps: HashMap<i64, AppUsage> = apps_for_day(conn, &tk)?.into_iter().map(|a| (a.id, a)).collect();

    // Fold in the live session (only the part that falls on today).
    if let Some(l) = live {
        for b in time::split_by_hour(tz, l.start, l.last_seen) {
            if b.day == today {
                by_hour[b.hour as usize] += b.ms;
                let e = match apps.entry(l.app_id) {
                    std::collections::hash_map::Entry::Occupied(o) => o.into_mut(),
                    std::collections::hash_map::Entry::Vacant(v) => v.insert(app_meta(conn, l.app_id)?),
                };
                e.ms += b.ms;
            }
        }
        if time::local_day(tz, l.start) == today {
            if let Some(e) = apps.get_mut(&l.app_id) {
                e.sessions += 1;
            }
        }
    }

    let mut top: Vec<AppUsage> = apps.into_values().filter(|a| a.ms > 0).collect();
    top.sort_by(|a, b| b.ms.cmp(&a.ms));

    let mut cats: HashMap<String, CategoryUsage> = HashMap::new();
    for a in &top {
        let key = a.category.clone().unwrap_or_else(|| "other".into());
        let color = a.color.clone().unwrap_or_else(|| "#8a93a6".into());
        cats.entry(key.clone()).or_insert(CategoryUsage { key, color, ms: 0 }).ms += a.ms;
    }
    let mut categories: Vec<CategoryUsage> = cats.into_values().collect();
    categories.sort_by(|a, b| b.ms.cmp(&a.ms));

    let yesterday_by_hour = hours(conn, &yk)?;
    let (day_start, day_end) = time::day_bounds(tz, today);
    let unlocks: i64 = conn.query_row(
        "SELECT COUNT(*) FROM system_events WHERE kind = 'unlock' AND ts_ms >= ?1 AND ts_ms < ?2",
        params![day_start, day_end],
        |r| r.get(0),
    )?;

    let top_game = top.iter().find(|a| a.is_game).cloned();
    let top_site = super::sites::top_site(conn, &tk)?.map(|(name, ms)| TopSite { name, ms });
    let top_track = super::music::top_track(conn, &tk)?;
    Ok(Overview {
        top_game,
        top_site,
        top_track,
        day: tk,
        total_ms: by_hour.iter().sum(),
        yesterday_ms: yesterday_by_hour.iter().sum(),
        by_hour,
        yesterday_by_hour,
        top_apps: top.into_iter().take(10).collect(),
        categories,
        unlocks,
        afk_ms: super::background::afk_ms(conn, day_start, day_end)?,
        live_app_id: live.map(|l| l.app_id),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::store;
    use chrono::FixedOffset;

    #[test]
    fn overview_merges_closed_and_live() {
        let tz = FixedOffset::east_opt(2 * 3600).unwrap();
        let at = |h: u32, m: u32| tz.with_ymd_and_hms(2026, 3, 5, h, m, 0).unwrap().timestamp_millis();
        let mut c = crate::db::open_in_memory().unwrap();
        let a = store::ensure_app(&c, r"C:\a.exe", || "A".into(), 0).unwrap();
        let b = store::ensure_app(&c, r"C:\b.exe", || "B".into(), 0).unwrap();
        let id = store::open_session(&c, a, at(9, 0), None).unwrap();
        store::close_session(&mut c, &tz, id, at(9, 30)).unwrap();
        let live = LiveSession { app_id: b, start: at(10, 0), last_seen: at(10, 45) };
        let o = overview(&c, &tz, at(10, 45), Some(live)).unwrap();
        assert_eq!(o.total_ms, 75 * 60_000);
        assert_eq!(o.top_apps[0].name, "B");
        assert_eq!(o.top_apps[0].sessions, 1);
        assert_eq!(o.by_hour[9], 30 * 60_000);
        assert_eq!(o.by_hour[10], 45 * 60_000);
    }
}
