//! Queries for the Apps screen and the per-app detail page.

use std::collections::HashMap;

use anyhow::Result;
use chrono::{NaiveDate, TimeZone};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::queries::LiveSession;
use crate::core::time;

/// Inclusive range of local days, 'YYYY-MM-DD'.
#[derive(Debug, Clone, Deserialize)]
pub struct DayRange {
    pub from: String,
    pub to: String,
}

impl DayRange {
    pub fn dates(&self) -> Result<(NaiveDate, NaiveDate)> {
        let f = NaiveDate::parse_from_str(&self.from, "%Y-%m-%d")?;
        let t = NaiveDate::parse_from_str(&self.to, "%Y-%m-%d")?;
        anyhow::ensure!(f <= t, "invalid range");
        anyhow::ensure!((t - f).num_days() <= 3660, "range too long");
        Ok((f, t))
    }
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AppRow {
    pub id: i64,
    pub name: String,
    pub exe_name: String,
    pub category: Option<String>,
    pub color: Option<String>,
    pub is_game: bool,
    pub has_icon: bool,
    pub ms: i64,
    pub sessions: i64,
    pub longest_ms: i64,
    pub days_active: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayPoint {
    pub day: String,
    pub ms: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppsSummary {
    pub total_ms: i64,
    pub days: i64,
    pub apps: Vec<AppRow>,
    pub daily: Vec<DayPoint>,
    /// Only for single-day ranges.
    pub hourly: Option<Vec<i64>>,
    pub live_app_id: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionRow {
    pub id: i64,
    pub start_ms: i64,
    pub end_ms: i64,
    pub title: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppDetail {
    pub id: i64,
    pub name: String,
    pub display_name: String,
    pub alias: Option<String>,
    pub exe_name: String,
    pub exe_path: String,
    pub category_id: Option<i64>,
    pub category: Option<String>,
    pub color: Option<String>,
    pub is_game: bool,
    pub ignored: bool,
    pub track_background: bool,
    /// Time the process was running in the range (only for background-tracked apps).
    pub background_ms: i64,
    pub has_icon: bool,
    pub first_seen: i64,
    pub ms: i64,
    pub sessions: i64,
    pub longest_ms: i64,
    pub days_active: i64,
    pub share: f64,
    pub daily: Vec<DayPoint>,
    pub hourly: Vec<i64>,
    pub recent: Vec<SessionRow>,
    pub live: bool,
    /// When the game was marked as completed.
    pub completed_at: Option<i64>,
    /// Play time (all time) up to the completion mark.
    pub completed_play_ms: Option<i64>,
    /// Play time over all time.
    pub all_time_ms: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: i64,
    pub key: String,
    pub name: Option<String>,
    pub color: String,
    pub productivity: i64,
    /// Apps + sites in this category.
    pub items: i64,
}

fn fill_days(from: NaiveDate, to: NaiveDate, data: HashMap<String, i64>) -> Vec<DayPoint> {
    from.iter_days()
        .take_while(|d| *d <= to)
        .map(|d| {
            let k = time::day_key(d);
            let ms = *data.get(&k).unwrap_or(&0);
            DayPoint { day: k, ms }
        })
        .collect()
}

/// Buckets of the live session that fall inside the range.
fn live_buckets<Tz: TimeZone>(tz: &Tz, live: &LiveSession, from: NaiveDate, to: NaiveDate) -> Vec<time::Bucket> {
    time::split_by_hour(tz, live.start, live.last_seen).into_iter().filter(|b| b.day >= from && b.day <= to).collect()
}

const APP_COLS: &str = "a.id, COALESCE(a.alias, a.display_name), a.exe_name, c.key, c.color, a.is_game IN (1, 2), a.icon IS NOT NULL";

pub fn summary<Tz: TimeZone>(conn: &Connection, tz: &Tz, range: &DayRange, live: Option<LiveSession>) -> Result<AppsSummary> {
    let (from, to) = range.dates()?;
    let mut st = conn.prepare_cached(&format!(
        "SELECT {APP_COLS}, SUM(d.ms), SUM(d.sessions), MAX(d.longest_ms), COUNT(*)
         FROM daily_app d
         JOIN apps a ON a.id = d.app_id
         LEFT JOIN categories c ON c.id = a.category_id
         WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0
         GROUP BY a.id"
    ))?;
    let mut apps: HashMap<i64, AppRow> = st
        .query_map(params![range.from, range.to], |r| {
            Ok(AppRow {
                id: r.get(0)?,
                name: r.get(1)?,
                exe_name: r.get(2)?,
                category: r.get(3)?,
                color: r.get(4)?,
                is_game: r.get::<_, i64>(5)? != 0,
                has_icon: r.get(6)?,
                ms: r.get(7)?,
                sessions: r.get(8)?,
                longest_ms: r.get(9)?,
                days_active: r.get(10)?,
            })
        })?
        .map(|r| r.map(|a| (a.id, a)))
        .collect::<Result<_, _>>()?;

    let mut daily_map: HashMap<String, i64> = HashMap::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT d.day, SUM(d.ms) FROM daily_app d JOIN apps a ON a.id = d.app_id
             WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0 GROUP BY d.day",
        )?;
        for row in st.query_map(params![range.from, range.to], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
            let (d, ms) = row?;
            daily_map.insert(d, ms);
        }
    }

    let mut hourly = if from == to {
        let mut v = vec![0i64; 24];
        let mut st = conn.prepare_cached("SELECT hour, ms FROM daily_hour WHERE day = ?1")?;
        for row in st.query_map([&range.from], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
            let (h, ms) = row?;
            v[h as usize] = ms;
        }
        Some(v)
    } else {
        None
    };

    let mut live_in_range = None;
    if let Some(l) = live {
        let buckets = live_buckets(tz, &l, from, to);
        if !buckets.is_empty() {
            live_in_range = Some(l.app_id);
            let row = match apps.get_mut(&l.app_id) {
                Some(r) => r,
                None => {
                    if let Some(meta) = app_row_meta(conn, l.app_id)? {
                        apps.insert(l.app_id, meta);
                    }
                    apps.get_mut(&l.app_id).expect("inserted")
                }
            };
            let live_ms: i64 = buckets.iter().map(|b| b.ms).sum();
            row.ms += live_ms;
            row.longest_ms = row.longest_ms.max(l.last_seen - l.start);
            if time::local_day(tz, l.start) >= from {
                row.sessions += 1;
            }
            for b in &buckets {
                *daily_map.entry(time::day_key(b.day)).or_default() += b.ms;
                if let Some(h) = hourly.as_mut() {
                    h[b.hour as usize] += b.ms;
                }
            }
        }
    }

    let mut list: Vec<AppRow> = apps.into_values().filter(|a| a.ms > 0).collect();
    list.sort_by(|a, b| b.ms.cmp(&a.ms));
    let daily = fill_days(from, to, daily_map);
    Ok(AppsSummary {
        total_ms: daily.iter().map(|d| d.ms).sum(),
        days: daily.len() as i64,
        apps: list,
        daily,
        hourly,
        live_app_id: live_in_range,
    })
}

fn app_row_meta(conn: &Connection, id: i64) -> Result<Option<AppRow>> {
    Ok(conn
        .query_row(
            &format!("SELECT {APP_COLS} FROM apps a LEFT JOIN categories c ON c.id = a.category_id WHERE a.id = ?1"),
            [id],
            |r| {
                Ok(AppRow {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    exe_name: r.get(2)?,
                    category: r.get(3)?,
                    color: r.get(4)?,
                    is_game: r.get::<_, i64>(5)? != 0,
                    has_icon: r.get(6)?,
                    ms: 0,
                    sessions: 0,
                    longest_ms: 0,
                    days_active: 0,
                })
            },
        )
        .optional()?)
}

pub fn detail<Tz: TimeZone>(
    conn: &Connection,
    tz: &Tz,
    id: i64,
    range: &DayRange,
    live: Option<LiveSession>,
) -> Result<Option<AppDetail>> {
    let (from, to) = range.dates()?;
    let (from_ms, _) = time::day_bounds(tz, from);
    let (_, to_ms) = time::day_bounds(tz, to);

    let meta = conn
        .query_row(
            "SELECT a.id, COALESCE(a.alias, a.display_name), a.display_name, a.alias, a.exe_name, a.exe_path,
                    a.category_id, c.key, c.color, a.is_game IN (1, 2), a.ignored, a.icon IS NOT NULL, a.first_seen, a.track_background, a.completed_at
             FROM apps a LEFT JOIN categories c ON c.id = a.category_id WHERE a.id = ?1",
            [id],
            |r| {
                Ok(AppDetail {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    display_name: r.get(2)?,
                    alias: r.get(3)?,
                    exe_name: r.get(4)?,
                    exe_path: r.get(5)?,
                    category_id: r.get(6)?,
                    category: r.get(7)?,
                    color: r.get(8)?,
                    is_game: r.get::<_, i64>(9)? != 0,
                    ignored: r.get::<_, i64>(10)? != 0,
                    track_background: r.get::<_, i64>(13)? != 0,
                    background_ms: 0,
                    has_icon: r.get(11)?,
                    first_seen: r.get(12)?,
                    ms: 0,
                    sessions: 0,
                    longest_ms: 0,
                    days_active: 0,
                    share: 0.0,
                    daily: vec![],
                    hourly: vec![0; 24],
                    recent: vec![],
                    live: false,
                    completed_at: r.get(14)?,
                    completed_play_ms: None,
                    all_time_ms: 0,
                })
            },
        )
        .optional()?;
    let Some(mut d) = meta else { return Ok(None) };
    d.all_time_ms = conn.query_row("SELECT COALESCE(SUM(ms), 0) FROM daily_app WHERE app_id = ?1", [id], |r| r.get(0))?;
    if let Some(at) = d.completed_at {
        d.completed_play_ms = Some(conn.query_row(
            "SELECT COALESCE(SUM(MIN(end_ms, ?2) - start_ms), 0) FROM sessions WHERE app_id = ?1 AND closed = 1 AND start_ms < ?2",
            params![id, at],
            |r| r.get(0),
        )?);
    }

    let mut daily_map: HashMap<String, i64> = HashMap::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT day, ms, sessions, longest_ms FROM daily_app WHERE app_id = ?1 AND day BETWEEN ?2 AND ?3",
        )?;
        let rows = st.query_map(params![id, range.from, range.to], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?))
        })?;
        for row in rows {
            let (day, ms, n, longest) = row?;
            d.ms += ms;
            d.sessions += n;
            d.longest_ms = d.longest_ms.max(longest);
            if ms > 0 {
                d.days_active += 1;
            }
            daily_map.insert(day, ms);
        }
    }

    // Hour-of-day distribution from raw sessions, clipped to the range.
    {
        let mut st = conn.prepare_cached(
            "SELECT start_ms, end_ms FROM sessions WHERE app_id = ?1 AND closed = 1 AND end_ms > ?2 AND start_ms < ?3",
        )?;
        for row in st.query_map(params![id, from_ms, to_ms], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
            let (s, e) = row?;
            for b in time::split_by_hour(tz, s.max(from_ms), e.min(to_ms)) {
                d.hourly[b.hour as usize] += b.ms;
            }
        }
    }

    if let Some(l) = live.filter(|l| l.app_id == id) {
        let buckets = live_buckets(tz, &l, from, to);
        if !buckets.is_empty() {
            d.live = true;
            for b in &buckets {
                d.ms += b.ms;
                d.hourly[b.hour as usize] += b.ms;
                let e = daily_map.entry(time::day_key(b.day)).or_default();
                if *e == 0 {
                    d.days_active += 1;
                }
                *e += b.ms;
            }
            d.sessions += 1;
            d.longest_ms = d.longest_ms.max(l.last_seen - l.start);
        }
    }

    let mut total: i64 = conn.query_row(
        "SELECT COALESCE(SUM(d.ms), 0) FROM daily_app d JOIN apps a ON a.id = d.app_id
         WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0",
        params![range.from, range.to],
        |r| r.get(0),
    )?;
    if let Some(l) = live {
        total += live_buckets(tz, &l, from, to).iter().map(|b| b.ms).sum::<i64>();
    }
    d.background_ms = super::background::bg_for_app(conn, tz, id, from_ms, to_ms)?.0;
    d.share = if total > 0 { (d.ms as f64 / total as f64).min(1.0) } else { 0.0 };
    d.daily = fill_days(from, to, daily_map);

    let mut st = conn.prepare_cached(
        "SELECT id, start_ms, end_ms, title FROM sessions
         WHERE app_id = ?1 AND closed = 1 AND start_ms < ?2 AND end_ms > ?3
         ORDER BY start_ms DESC LIMIT 30",
    )?;
    d.recent = st
        .query_map(params![id, to_ms, from_ms], |r| {
            Ok(SessionRow { id: r.get(0)?, start_ms: r.get(1)?, end_ms: r.get(2)?, title: r.get(3)? })
        })?
        .collect::<Result<_, _>>()?;
    Ok(Some(d))
}

pub fn categories(conn: &Connection) -> Result<Vec<Category>> {
    let mut st = conn.prepare_cached(
        "SELECT c.id, c.key, c.name, c.color, c.productivity,
                (SELECT COUNT(*) FROM apps a WHERE a.category_id = c.id) + (SELECT COUNT(*) FROM sites s WHERE s.category_id = c.id)
         FROM categories c ORDER BY c.sort, c.id",
    )?;
    let rows = st.query_map([], |r| {
        Ok(Category { id: r.get(0)?, key: r.get(1)?, name: r.get(2)?, color: r.get(3)?, productivity: r.get(4)?, items: r.get(5)? })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryPatch {
    /// Empty / None = the built-in localized name.
    pub name: Option<String>,
    pub color: String,
    pub productivity: i64,
}

fn check_patch(p: &CategoryPatch) -> Result<Option<String>> {
    anyhow::ensure!(p.color.len() == 7 && p.color.starts_with('#') && p.color[1..].chars().all(|c| c.is_ascii_hexdigit()), "bad color");
    anyhow::ensure!((-2..=2).contains(&p.productivity), "bad productivity");
    let name = p.name.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(|s| s.chars().take(40).collect());
    Ok(name)
}

pub fn update_category(conn: &Connection, id: i64, p: &CategoryPatch) -> Result<()> {
    let name = check_patch(p)?;
    let n = conn.execute("UPDATE categories SET name = ?2, color = ?3, productivity = ?4 WHERE id = ?1", params![id, name, p.color, p.productivity])?;
    anyhow::ensure!(n == 1, "no such category");
    Ok(())
}

pub fn create_category(conn: &Connection, p: &CategoryPatch, now_ms: i64) -> Result<i64> {
    let name = check_patch(p)?;
    anyhow::ensure!(name.is_some(), "name required");
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0))?;
    anyhow::ensure!(count < 40, "too many categories");
    conn.execute(
        "INSERT INTO categories (key, name, color, productivity, sort)
         VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(sort), 0) + 1 FROM categories))",
        params![format!("custom-{now_ms:x}"), name, p.color, p.productivity],
    )?;
    Ok(conn.last_insert_rowid())
}

/// Only custom categories can go; their apps and sites move to "other", their goals are removed.
pub fn delete_category(conn: &mut Connection, id: i64) -> Result<()> {
    let key: String = conn.query_row("SELECT key FROM categories WHERE id = ?1", [id], |r| r.get(0))?;
    anyhow::ensure!(key.starts_with("custom-"), "built-in categories cannot be deleted");
    let tx = conn.transaction()?;
    let other = "(SELECT id FROM categories WHERE key = 'other')";
    tx.execute(&format!("UPDATE apps SET category_id = {other} WHERE category_id = ?1"), [id])?;
    tx.execute(&format!("UPDATE sites SET category_id = {other} WHERE category_id = ?1"), [id])?;
    tx.execute("DELETE FROM goals WHERE scope = 'category' AND target_id = ?1", [id])?;
    tx.execute("DELETE FROM categories WHERE id = ?1", [id])?;
    tx.commit()?;
    Ok(())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPatch {
    pub alias: Option<String>,
    pub category_id: Option<i64>,
    pub ignored: bool,
}

pub fn update_app(conn: &Connection, id: i64, p: &AppPatch) -> Result<()> {
    let alias = p.alias.as_deref().map(str::trim).filter(|s| !s.is_empty());
    conn.execute(
        "UPDATE apps SET alias = ?2, category_id = ?3, ignored = ?4 WHERE id = ?1",
        params![id, alias, p.category_id, p.ignored as i64],
    )?;
    Ok(())
}

pub fn icon(conn: &Connection, id: i64) -> Result<Option<Vec<u8>>> {
    Ok(conn.query_row("SELECT icon FROM apps WHERE id = ?1", [id], |r| r.get::<_, Option<Vec<u8>>>(0)).optional()?.flatten())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::store;
    use chrono::FixedOffset;

    fn setup() -> (Connection, FixedOffset, i64, i64) {
        let tz = FixedOffset::east_opt(2 * 3600).unwrap();
        let mut c = crate::db::open_in_memory().unwrap();
        let a = store::ensure_app(&c, r"C:\code.exe", || "Code".into(), 0).unwrap();
        let b = store::ensure_app(&c, r"C:\game.exe", || "Game".into(), 0).unwrap();
        let at = |d: u32, h: u32, m: u32| tz.with_ymd_and_hms(2026, 3, d, h, m, 0).unwrap().timestamp_millis();
        for (app, s, e) in [
            (a, at(1, 9, 0), at(1, 11, 0)),
            (a, at(2, 9, 0), at(2, 10, 0)),
            (b, at(2, 20, 0), at(2, 23, 0)),
            (b, at(3, 23, 30), at(4, 0, 30)), // crosses midnight
        ] {
            let id = store::open_session(&c, app, s, None).unwrap();
            store::close_session(&mut c, &tz, id, e).unwrap();
        }
        (c, tz, a, b)
    }

    fn r(from: &str, to: &str) -> DayRange {
        DayRange { from: from.into(), to: to.into() }
    }

    #[test]
    fn summary_over_range_and_single_day() {
        let (c, tz, a, b) = setup();
        let s = summary(&c, &tz, &r("2026-03-01", "2026-03-04"), None).unwrap();
        assert_eq!(s.total_ms, 7 * 3_600_000);
        assert_eq!(s.days, 4);
        assert_eq!(s.apps[0].id, b);
        assert_eq!(s.apps[0].ms, 4 * 3_600_000);
        assert_eq!(s.apps[0].days_active, 3);
        assert_eq!(s.apps[1].id, a);
        assert!(s.hourly.is_none());
        assert_eq!(s.daily[3].ms, 30 * 60_000);

        let one = summary(&c, &tz, &r("2026-03-03", "2026-03-03"), None).unwrap();
        assert_eq!(one.total_ms, 30 * 60_000);
        assert_eq!(one.hourly.unwrap()[23], 30 * 60_000);
    }

    #[test]
    fn detail_clips_hours_to_range_and_counts_live() {
        let (c, tz, _a, b) = setup();
        let d = detail(&c, &tz, b, &r("2026-03-04", "2026-03-04"), None).unwrap().unwrap();
        assert_eq!(d.ms, 30 * 60_000);
        assert_eq!(d.hourly[0], 30 * 60_000);
        assert_eq!(d.hourly[23], 0, "the 23:30 part belongs to the previous day");
        assert_eq!(d.recent.len(), 1);

        let at = tz.with_ymd_and_hms(2026, 3, 4, 10, 0, 0).unwrap().timestamp_millis();
        let live = LiveSession { app_id: b, start: at, last_seen: at + 600_000 };
        let d = detail(&c, &tz, b, &r("2026-03-04", "2026-03-04"), Some(live)).unwrap().unwrap();
        assert!(d.live);
        assert_eq!(d.ms, 40 * 60_000);
        assert!((d.share - 1.0).abs() < 1e-9);
    }

    #[test]
    fn update_app_trims_alias_and_ignores() {
        let (c, tz, a, _) = setup();
        update_app(&c, a, &AppPatch { alias: Some("  ".into()), category_id: None, ignored: true }).unwrap();
        let s = summary(&c, &tz, &r("2026-03-01", "2026-03-04"), None).unwrap();
        assert!(s.apps.iter().all(|x| x.id != a));
        update_app(&c, a, &AppPatch { alias: Some(" Редактор ".into()), category_id: None, ignored: false }).unwrap();
        let d = detail(&c, &tz, a, &r("2026-03-01", "2026-03-04"), None).unwrap().unwrap();
        assert_eq!(d.name, "Редактор");
    }

    #[test]
    fn category_editing() {
        let mut c = crate::db::open_in_memory().unwrap();
        let p = |name: Option<&str>, color: &str, w: i64| CategoryPatch { name: name.map(Into::into), color: color.into(), productivity: w };
        assert!(create_category(&c, &p(None, "#112233", 1), 1).is_err(), "name required");
        assert!(create_category(&c, &p(Some("X"), "red", 1), 1).is_err());
        assert!(create_category(&c, &p(Some("X"), "#112233", 3), 1).is_err());
        let id = create_category(&c, &p(Some("  Хобби  "), "#112233", 1), 1).unwrap();
        let app = store::ensure_app(&c, r"C:\x\blender.exe", || "Blender".into(), 0).unwrap();
        c.execute("UPDATE apps SET category_id = ?1 WHERE id = ?2", params![id, app]).unwrap();
        let cats = categories(&c).unwrap();
        let mine = cats.iter().find(|x| x.id == id).unwrap();
        assert_eq!((mine.name.as_deref(), mine.items), (Some("Хобби"), 1));

        let work = cats.iter().find(|x| x.key == "work").unwrap().id;
        update_category(&c, work, &p(Some(""), "#000000", 1)).unwrap();
        let w = categories(&c).unwrap().into_iter().find(|x| x.id == work).unwrap();
        assert_eq!((w.name, w.productivity), (None, 1));
        assert!(delete_category(&mut c, work).is_err(), "built-in stays");

        delete_category(&mut c, id).unwrap();
        let key: String = c.query_row("SELECT c.key FROM apps a JOIN categories c ON c.id = a.category_id WHERE a.id = ?1", [app], |r| r.get(0)).unwrap();
        assert_eq!(key, "other");
    }
}
