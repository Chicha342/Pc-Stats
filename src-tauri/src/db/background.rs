//! Background app time (process running, not necessarily in front) and AFK periods.
//!
//! Both are plain intervals in their own tables; they never touch the foreground
//! sessions or the screen-time aggregates, so screen time is not double-counted.

use std::collections::HashMap;

use anyhow::Result;
use chrono::TimeZone;
use rusqlite::{params, Connection};

use crate::core::time;

// ---------- writes (tracker) ----------

pub fn start_bg(conn: &Connection, app_id: i64, at: i64) -> Result<i64> {
    conn.execute("INSERT INTO bg_sessions (app_id, start_ms, end_ms) VALUES (?1, ?2, ?2)", params![app_id, at])?;
    Ok(conn.last_insert_rowid())
}

pub fn touch_bg(conn: &Connection, id: i64, end: i64) -> Result<()> {
    conn.execute("UPDATE bg_sessions SET end_ms = MAX(start_ms, ?2) WHERE id = ?1", params![id, end])?;
    Ok(())
}

pub fn start_afk(conn: &Connection, start: i64, now: i64) -> Result<i64> {
    conn.execute("INSERT INTO afk_periods (start_ms, end_ms) VALUES (?1, ?2)", params![start, now.max(start)])?;
    Ok(conn.last_insert_rowid())
}

pub fn touch_afk(conn: &Connection, id: i64, end: i64) -> Result<()> {
    conn.execute("UPDATE afk_periods SET end_ms = MAX(start_ms, ?2) WHERE id = ?1", params![id, end])?;
    Ok(())
}

pub fn set_track_background(conn: &Connection, app_id: i64, on: bool) -> Result<()> {
    conn.execute("UPDATE apps SET track_background = ?2 WHERE id = ?1", params![app_id, on as i64])?;
    Ok(())
}

/// Apps to watch in the background: (id, exe_path). Ignored apps are skipped.
pub fn flagged_apps(conn: &Connection) -> Result<Vec<(i64, String)>> {
    let mut st = conn.prepare("SELECT id, exe_path FROM apps WHERE track_background = 1 AND ignored = 0")?;
    let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

// ---------- reads ----------

fn clipped(rows: impl Iterator<Item = (i64, i64)>, from: i64, to: i64) -> impl Iterator<Item = (i64, i64)> {
    rows.filter_map(move |(s, e)| {
        let (s, e) = (s.max(from), e.min(to));
        (e > s).then_some((s, e))
    })
}

/// AFK intervals overlapping [from, to), clipped to it.
pub fn afk_segments(conn: &Connection, from: i64, to: i64) -> Result<Vec<(i64, i64)>> {
    let mut st = conn.prepare_cached("SELECT start_ms, end_ms FROM afk_periods WHERE end_ms > ?1 AND start_ms < ?2 ORDER BY start_ms")?;
    let rows: Vec<(i64, i64)> = st.query_map(params![from, to], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?;
    Ok(clipped(rows.into_iter(), from, to).collect())
}

pub fn afk_ms(conn: &Connection, from: i64, to: i64) -> Result<i64> {
    Ok(afk_segments(conn, from, to)?.iter().map(|(s, e)| e - s).sum())
}

/// Background intervals of all apps overlapping [from, to): (app_id, start, end).
pub fn bg_segments(conn: &Connection, from: i64, to: i64) -> Result<Vec<(i64, i64, i64)>> {
    let mut st = conn.prepare_cached(
        "SELECT b.app_id, b.start_ms, b.end_ms FROM bg_sessions b JOIN apps a ON a.id = b.app_id
         WHERE a.ignored = 0 AND b.end_ms > ?1 AND b.start_ms < ?2 ORDER BY b.start_ms",
    )?;
    let rows: Vec<(i64, i64, i64)> = st.query_map(params![from, to], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<_, _>>()?;
    Ok(rows
        .into_iter()
        .filter_map(|(id, s, e)| {
            let (s, e) = (s.max(from), e.min(to));
            (e > s).then_some((id, s, e))
        })
        .collect())
}

/// Background time of one app in [from, to), total and per local day.
pub fn bg_for_app<Tz: TimeZone>(conn: &Connection, tz: &Tz, app_id: i64, from: i64, to: i64) -> Result<(i64, HashMap<String, i64>)> {
    let mut st = conn.prepare_cached("SELECT start_ms, end_ms FROM bg_sessions WHERE app_id = ?1 AND end_ms > ?2 AND start_ms < ?3")?;
    let rows: Vec<(i64, i64)> = st.query_map(params![app_id, from, to], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?;
    let mut total = 0;
    let mut by_day: HashMap<String, i64> = HashMap::new();
    for (s, e) in clipped(rows.into_iter(), from, to) {
        total += e - s;
        for b in time::split_by_hour(tz, s, e) {
            *by_day.entry(time::day_key(b.day)).or_default() += b.ms;
        }
    }
    Ok((total, by_day))
}

/// Delete background and AFK history overlapping [from, to) (None = everything).
pub fn delete(conn: &Connection, range: Option<(i64, i64)>) -> Result<usize> {
    let (from, to) = range.unwrap_or((i64::MIN, i64::MAX));
    let a = conn.execute("DELETE FROM bg_sessions WHERE start_ms >= ?1 AND start_ms < ?2", params![from, to])?;
    let b = conn.execute("DELETE FROM afk_periods WHERE start_ms >= ?1 AND start_ms < ?2", params![from, to])?;
    Ok(a + b)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::store;
    use chrono::FixedOffset;

    #[test]
    fn background_and_afk_are_clipped_and_split_by_day() {
        let tz = FixedOffset::east_opt(2 * 3600).unwrap();
        let at = |d: u32, h: u32| tz.with_ymd_and_hms(2026, 3, d, h, 0, 0).unwrap().timestamp_millis();
        let c = crate::db::open_in_memory().unwrap();
        let app = store::ensure_app(&c, r"C:\spotify.exe", || "Spotify".into(), 0).unwrap();
        set_track_background(&c, app, true).unwrap();
        assert_eq!(flagged_apps(&c).unwrap(), vec![(app, r"C:\spotify.exe".to_string())]);

        // 22:00 on the 5th → 02:00 on the 6th, extended by touches.
        let id = start_bg(&c, app, at(5, 22)).unwrap();
        touch_bg(&c, id, at(6, 1)).unwrap();
        touch_bg(&c, id, at(6, 2)).unwrap();
        let (total, days) = bg_for_app(&c, &tz, app, at(5, 0), at(7, 0)).unwrap();
        assert_eq!(total, 4 * 3_600_000);
        assert_eq!(days["2026-03-05"], 2 * 3_600_000);
        assert_eq!(days["2026-03-06"], 2 * 3_600_000);
        // Only the 6th.
        assert_eq!(bg_for_app(&c, &tz, app, at(6, 0), at(7, 0)).unwrap().0, 2 * 3_600_000);
        assert_eq!(bg_segments(&c, at(6, 0), at(7, 0)).unwrap(), vec![(app, at(6, 0), at(6, 2))]);

        let afk = start_afk(&c, at(6, 10), at(6, 10)).unwrap();
        touch_afk(&c, afk, at(6, 11)).unwrap();
        touch_afk(&c, afk, at(6, 9)).unwrap(); // never before start
        assert_eq!(afk_ms(&c, at(6, 0), at(7, 0)).unwrap(), 0);
        touch_afk(&c, afk, at(6, 11)).unwrap();
        assert_eq!(afk_ms(&c, at(6, 0), at(7, 0)).unwrap(), 3_600_000);
        assert_eq!(afk_ms(&c, at(6, 10) + 1_800_000, at(7, 0)).unwrap(), 1_800_000);

        // Ignored apps drop out of the watch list and the timeline.
        c.execute("UPDATE apps SET ignored = 1", []).unwrap();
        assert!(flagged_apps(&c).unwrap().is_empty());
        assert!(bg_segments(&c, at(6, 0), at(7, 0)).unwrap().is_empty());

        assert_eq!(delete(&c, None).unwrap(), 2);
    }
}
