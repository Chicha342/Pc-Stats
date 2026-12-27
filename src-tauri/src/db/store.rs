//! Write path: apps, sessions, aggregates, system events.

use anyhow::Result;
use chrono::TimeZone;
use rusqlite::{params, Connection, OptionalExtension, Transaction};

use crate::core::{categories, time};

/// Display names that unrelated programs share; for these the exe name must match too.
/// Keep in sync with migration 0008.
const GENERIC_NAMES: [&str; 16] = [
    "electron", "python", "pythonw", "java(tm) platform se binary", "openjdk platform binary",
    "node.js javascript runtime", "node.js", "nw.js", "chromium", "microsoft edge webview2",
    "windows command processor", "console window host", "com surrogate", "runtime broker",
    "application frame host", "host process for windows services",
];

/// Key that identifies one program across versions and paths.
pub fn merge_key(display_name: &str, exe_name: &str) -> String {
    let d = display_name.trim().to_ascii_lowercase();
    if d.is_empty() || GENERIC_NAMES.contains(&d.as_str()) {
        format!("{d}|{}", exe_name.to_ascii_lowercase())
    } else {
        d
    }
}

/// Find or create the app row for an executable path. A new path of a program
/// already known (new version folder, renamed exe) joins that program's row,
/// which then points at the new path.
pub fn ensure_app(conn: &Connection, exe_path: &str, display_name: impl FnOnce() -> String, now: i64) -> Result<i64> {
    if let Some(id) = conn
        .query_row("SELECT id FROM apps WHERE exe_path = ?1", [exe_path], |r| r.get::<_, i64>(0))
        .optional()?
    {
        conn.execute("UPDATE apps SET last_seen = ?2 WHERE id = ?1", params![id, now])?;
        return Ok(id);
    }
    let exe_name = exe_path.rsplit(['\\', '/']).next().unwrap_or(exe_path).to_string();
    let name = display_name();
    let key = merge_key(&name, &exe_name);
    let same = {
        let mut st = conn.prepare_cached("SELECT id, display_name, exe_name FROM apps ORDER BY id")?;
        let rows = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?)))?;
        let mut found = None;
        for row in rows {
            let (id, d, e) = row?;
            if merge_key(&d, &e) == key {
                found = Some(id);
                break;
            }
        }
        found
    };
    if let Some(id) = same {
        conn.execute("UPDATE apps SET exe_path = ?2, exe_name = ?3, last_seen = ?4 WHERE id = ?1", params![id, exe_path, exe_name, now])?;
        return Ok(id);
    }
    let category_key = categories::guess_path(exe_path);
    conn.execute(
        "INSERT INTO apps (exe_path, exe_name, display_name, category_id, first_seen, last_seen)
         VALUES (?1, ?2, ?3, (SELECT id FROM categories WHERE key = ?4), ?5, ?5)",
        params![exe_path, exe_name, name, category_key, now],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn open_session(conn: &Connection, app_id: i64, start: i64, title: Option<&str>) -> Result<i64> {
    conn.execute(
        "INSERT INTO sessions (app_id, start_ms, end_ms, title, closed) VALUES (?1, ?2, ?2, ?3, 0)",
        params![app_id, start, title],
    )?;
    Ok(conn.last_insert_rowid())
}

/// Checkpoint an open session so a crash loses at most a few seconds.
pub fn touch_session(conn: &Connection, id: i64, end: i64) -> Result<()> {
    conn.execute("UPDATE sessions SET end_ms = MAX(start_ms, ?2) WHERE id = ?1 AND closed = 0", params![id, end])?;
    Ok(())
}

/// Sessions shorter than this are dropped as noise (alt-tab flicker).
pub const MIN_SESSION_MS: i64 = 1_000;

pub fn close_session<Tz: TimeZone>(conn: &mut Connection, tz: &Tz, id: i64, end: i64) -> Result<()> {
    let tx = conn.transaction()?;
    close_in_tx(&tx, tz, id, end)?;
    tx.commit()?;
    Ok(())
}

fn close_in_tx<Tz: TimeZone>(tx: &Transaction, tz: &Tz, id: i64, end: i64) -> Result<()> {
    let Some((app_id, start, closed)) = tx
        .query_row("SELECT app_id, start_ms, closed FROM sessions WHERE id = ?1", [id], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?))
        })
        .optional()?
    else {
        return Ok(());
    };
    if closed != 0 {
        return Ok(());
    }
    let end = end.max(start);
    if end - start < MIN_SESSION_MS {
        tx.execute("DELETE FROM sessions WHERE id = ?1", [id])?;
        return Ok(());
    }
    tx.execute("UPDATE sessions SET end_ms = ?2, closed = 1 WHERE id = ?1", params![id, end])?;
    aggregate(tx, tz, app_id, start, end)?;
    Ok(())
}

/// Add one closed session to the daily_* aggregates (split at local midnight / hours).
fn aggregate<Tz: TimeZone>(conn: &Connection, tz: &Tz, app_id: i64, start: i64, end: i64) -> Result<()> {
    let mut hour_stmt = conn.prepare_cached(
        "INSERT INTO daily_hour (day, hour, ms) VALUES (?1, ?2, ?3)
         ON CONFLICT(day, hour) DO UPDATE SET ms = ms + excluded.ms",
    )?;
    for b in time::split_by_hour(tz, start, end) {
        hour_stmt.execute(params![time::day_key(b.day), b.hour, b.ms])?;
    }
    let mut app_stmt = conn.prepare_cached(
        "INSERT INTO daily_app (day, app_id, ms, sessions, longest_ms) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(day, app_id) DO UPDATE SET
            ms = ms + excluded.ms,
            sessions = sessions + excluded.sessions,
            longest_ms = MAX(longest_ms, excluded.longest_ms)",
    )?;
    for (i, (day, ms)) in time::split_by_day(tz, start, end).into_iter().enumerate() {
        let first = i == 0;
        app_stmt.execute(params![
            time::day_key(day),
            app_id,
            ms,
            if first { 1 } else { 0 },
            if first { end - start } else { 0 }
        ])?;
    }
    Ok(())
}

/// Close sessions left open by a crash / power loss at their last checkpoint.
pub fn recover_open_sessions<Tz: TimeZone>(conn: &mut Connection, tz: &Tz) -> Result<usize> {
    let open: Vec<(i64, i64)> = {
        let mut st = conn.prepare("SELECT id, end_ms FROM sessions WHERE closed = 0")?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.collect::<Result<_, _>>()?
    };
    let tx = conn.transaction()?;
    for (id, end) in &open {
        close_in_tx(&tx, tz, *id, *end)?;
    }
    tx.commit()?;
    Ok(open.len())
}

/// Recompute all aggregates from sessions (after import, demo generation, timezone change).
pub fn rebuild_aggregates<Tz: TimeZone>(conn: &mut Connection, tz: &Tz) -> Result<()> {
    let tx = conn.transaction()?;
    tx.execute_batch("DELETE FROM daily_hour; DELETE FROM daily_app;")?;
    {
        let mut st = tx.prepare("SELECT app_id, start_ms, end_ms FROM sessions WHERE closed = 1")?;
        let rows: Vec<(i64, i64, i64)> =
            st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<_, _>>()?;
        for (app_id, s, e) in rows {
            aggregate(&tx, tz, app_id, s, e)?;
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn log_event(conn: &Connection, ts: i64, kind: &str) -> Result<()> {
    conn.execute("INSERT INTO system_events (ts_ms, kind) VALUES (?1, ?2)", params![ts, kind])?;
    Ok(())
}

/// Record the boot time once (GetTickCount64-based, so ±a few seconds).
pub fn log_boot_once(conn: &Connection, boot_ts: i64) -> Result<()> {
    let exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM system_events WHERE kind = 'boot' AND ts_ms BETWEEN ?1 - 120000 AND ?1 + 120000)",
        [boot_ts],
        |r| r.get(0),
    )?;
    if !exists {
        log_event(conn, boot_ts, "boot")?;
    }
    Ok(())
}

/// Apps never classified as game / not-game (id, exe_path).
pub fn unclassified_apps(conn: &Connection) -> Result<Vec<(i64, String)>> {
    let mut st = conn.prepare_cached("SELECT id, exe_path FROM apps WHERE is_game = 0")?;
    let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Auto-mark an app as a game (only if neither auto nor the user decided yet).
/// Moves it to the "games" category when it was uncategorized / "other".
pub fn mark_game(conn: &Connection, app_id: i64, source: &str, name: Option<&str>) -> Result<bool> {
    let n = conn.execute(
        "UPDATE apps SET is_game = 1, game_source = ?2, display_name = COALESCE(?3, display_name),
            category_id = CASE WHEN category_id IS NULL OR category_id = (SELECT id FROM categories WHERE key = 'other')
                               THEN (SELECT id FROM categories WHERE key = 'games') ELSE category_id END
         WHERE id = ?1 AND is_game = 0",
        params![app_id, source, name],
    )?;
    Ok(n > 0)
}

/// Marks a game as completed (now) or clears the mark.
pub fn set_completed(conn: &Connection, app_id: i64, completed: bool, now: i64) -> Result<()> {
    conn.execute(
        "UPDATE apps SET completed_at = CASE WHEN ?2 THEN COALESCE(completed_at, ?3) ELSE NULL END WHERE id = ?1",
        params![app_id, completed, now],
    )?;
    Ok(())
}

/// Manual decision from the UI; sticks (auto-detection never overrides it).
pub fn set_game_by_user(conn: &Connection, app_id: i64, is_game: bool) -> Result<()> {
    use crate::core::games::{GAME_USER_NO, GAME_USER_YES};
    conn.execute(
        "UPDATE apps SET is_game = ?2,
            game_source = CASE WHEN ?3 THEN COALESCE(game_source, 'manual') ELSE game_source END,
            category_id = CASE
                WHEN ?3 AND (category_id IS NULL OR category_id = (SELECT id FROM categories WHERE key = 'other'))
                    THEN (SELECT id FROM categories WHERE key = 'games')
                WHEN NOT ?3 AND category_id = (SELECT id FROM categories WHERE key = 'games')
                    THEN (SELECT id FROM categories WHERE key = 'other')
                ELSE category_id END
         WHERE id = ?1",
        params![app_id, if is_game { GAME_USER_YES } else { GAME_USER_NO }, is_game],
    )?;
    Ok(())
}

/// Apps whose icon hasn't been extracted yet (id, exe_path).
pub fn apps_missing_icon(conn: &Connection, limit: i64) -> Result<Vec<(i64, String)>> {
    let mut st = conn.prepare_cached("SELECT id, exe_path FROM apps WHERE icon_checked = 0 LIMIT ?1")?;
    let rows = st.query_map([limit], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn set_icon(conn: &Connection, app_id: i64, png: Option<&[u8]>) -> Result<()> {
    conn.execute("UPDATE apps SET icon = ?2, icon_checked = 1 WHERE id = ?1", params![app_id, png])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    #[test]
    fn new_version_path_joins_the_same_app() {
        let c = crate::db::open_in_memory().unwrap();
        let old = r"C:\Program Files\WindowsApps\Claude_1.0_x64\app\claude.exe";
        let new = r"C:\Program Files\WindowsApps\Claude_1.1_x64\app\claude.exe";
        let a = ensure_app(&c, old, || "Claude".into(), 1).unwrap();
        let b = ensure_app(&c, new, || "Claude".into(), 2).unwrap();
        assert_eq!(a, b);
        let path: String = c.query_row("SELECT exe_path FROM apps WHERE id = ?1", [a], |r| r.get(0)).unwrap();
        assert_eq!(path, new);
        // Renamed exe of the same program.
        assert_eq!(ensure_app(&c, r"D:\x\PC Stats 1.0.1.exe", || "PC Stats".into(), 3).unwrap(), ensure_app(&c, r"D:\x\PC Stats 1.0.2.exe", || "PC Stats".into(), 4).unwrap());
        // Generic names stay apart unless the exe name matches.
        let e1 = ensure_app(&c, r"C:\a\foo.exe", || "Electron".into(), 5).unwrap();
        let e2 = ensure_app(&c, r"C:\b\bar.exe", || "Electron".into(), 6).unwrap();
        let e3 = ensure_app(&c, r"C:\c\foo.exe", || "Electron".into(), 7).unwrap();
        assert_ne!(e1, e2);
        assert_eq!(e1, e3);
    }

    #[test]
    fn migration_merges_existing_duplicates() {
        let c = crate::db::open_in_memory().unwrap();
        let ins = |path: &str, exe: &str, name: &str, seen: i64| {
            c.execute(
                "INSERT INTO apps (exe_path, exe_name, display_name, first_seen, last_seen) VALUES (?1, ?2, ?3, ?4, ?4)",
                params![path, exe, name, seen],
            )
            .unwrap();
            c.last_insert_rowid()
        };
        let a = ins(r"C:\v1\claude.exe", "claude.exe", "Claude", 10);
        let b = ins(r"C:\v2\claude.exe", "claude.exe", "Claude", 20);
        let other = ins(r"C:\x\foo.exe", "foo.exe", "Foo", 5);
        c.execute("UPDATE apps SET alias = 'My Claude', track_background = 1 WHERE id = ?1", [b]).unwrap();
        for (app, s, e) in [(a, 0, 1000), (b, 2000, 5000)] {
            c.execute("INSERT INTO sessions (app_id, start_ms, end_ms, closed) VALUES (?1, ?2, ?3, 1)", params![app, s, e]).unwrap();
        }
        c.execute("INSERT INTO daily_app (day, app_id, ms, sessions, longest_ms) VALUES ('2026-03-01', ?1, 1000, 1, 1000), ('2026-03-01', ?2, 3000, 1, 3000), ('2026-03-02', ?2, 7, 1, 7)", params![a, b]).unwrap();
        c.execute("INSERT INTO goals (kind, scope, target_id, minutes, created_ms) VALUES ('limit', 'app', ?1, 30, 0)", [b]).unwrap();

        c.execute_batch(include_str!("migrations/0008_merge_app_versions.sql")).unwrap();

        let n: i64 = c.query_row("SELECT COUNT(*) FROM apps", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 2);
        let (path, alias, bg): (String, Option<String>, i64) = c
            .query_row("SELECT exe_path, alias, track_background FROM apps WHERE id = ?1", [a], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap();
        assert_eq!((path.as_str(), alias.as_deref(), bg), (r"C:\v2\claude.exe", Some("My Claude"), 1));
        let sessions: i64 = c.query_row("SELECT COUNT(*) FROM sessions WHERE app_id = ?1", [a], |r| r.get(0)).unwrap();
        assert_eq!(sessions, 2);
        let (ms, cnt, longest): (i64, i64, i64) = c
            .query_row("SELECT ms, sessions, longest_ms FROM daily_app WHERE day = '2026-03-01' AND app_id = ?1", [a], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap();
        assert_eq!((ms, cnt, longest), (4000, 2, 3000));
        assert_eq!(day_ms(&c, "2026-03-02"), 7);
        let goal: i64 = c.query_row("SELECT target_id FROM goals", [], |r| r.get(0)).unwrap();
        assert_eq!(goal, a);
        let foo: i64 = c.query_row("SELECT COUNT(*) FROM apps WHERE id = ?1", [other], |r| r.get(0)).unwrap();
        assert_eq!(foo, 1);
    }

    fn tz() -> FixedOffset {
        FixedOffset::east_opt(2 * 3600).unwrap()
    }
    fn at(d: u32, h: u32, m: u32) -> i64 {
        tz().with_ymd_and_hms(2026, 3, d, h, m, 0).unwrap().timestamp_millis()
    }
    fn day_ms(c: &Connection, day: &str) -> i64 {
        c.query_row("SELECT COALESCE(SUM(ms),0) FROM daily_app WHERE day = ?1", [day], |r| r.get(0)).unwrap()
    }

    #[test]
    fn midnight_session_aggregates_into_both_days() {
        let mut c = crate::db::open_in_memory().unwrap();
        let app = ensure_app(&c, r"C:\x\code.exe", || "VS Code".into(), 0).unwrap();
        let id = open_session(&c, app, at(1, 23, 40), None).unwrap();
        close_session(&mut c, &tz(), id, at(2, 0, 20)).unwrap();
        assert_eq!(day_ms(&c, "2026-03-01"), 20 * 60_000);
        assert_eq!(day_ms(&c, "2026-03-02"), 20 * 60_000);
        let (s1, s2): (i64, i64) = c
            .query_row(
                "SELECT (SELECT sessions FROM daily_app WHERE day='2026-03-01'), (SELECT sessions FROM daily_app WHERE day='2026-03-02')",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((s1, s2), (1, 0));
        let h0: i64 = c.query_row("SELECT ms FROM daily_hour WHERE day='2026-03-02' AND hour=0", [], |r| r.get(0)).unwrap();
        assert_eq!(h0, 20 * 60_000);
    }

    #[test]
    fn work_category_is_guessed_and_noise_dropped() {
        let mut c = crate::db::open_in_memory().unwrap();
        let app = ensure_app(&c, r"C:\x\Code.exe", || "VS Code".into(), 0).unwrap();
        let cat: String = c
            .query_row("SELECT c.key FROM apps a JOIN categories c ON c.id = a.category_id WHERE a.id = ?1", [app], |r| r.get(0))
            .unwrap();
        assert_eq!(cat, "work");
        let id = open_session(&c, app, 1000, None).unwrap();
        close_session(&mut c, &tz(), id, 1500).unwrap();
        let n: i64 = c.query_row("SELECT COUNT(*) FROM sessions", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn crash_recovery_and_rebuild_match() {
        let mut c = crate::db::open_in_memory().unwrap();
        let app = ensure_app(&c, r"C:\x\a.exe", || "A".into(), 0).unwrap();
        let id = open_session(&c, app, at(5, 10, 0), None).unwrap();
        touch_session(&c, id, at(5, 10, 30)).unwrap();
        assert_eq!(recover_open_sessions(&mut c, &tz()).unwrap(), 1);
        assert_eq!(day_ms(&c, "2026-03-05"), 30 * 60_000);
        rebuild_aggregates(&mut c, &tz()).unwrap();
        assert_eq!(day_ms(&c, "2026-03-05"), 30 * 60_000);
    }

    #[test]
    fn longest_session_tracked() {
        let mut c = crate::db::open_in_memory().unwrap();
        let app = ensure_app(&c, r"C:\x\a.exe", || "A".into(), 0).unwrap();
        for (s, e) in [(at(5, 9, 0), at(5, 9, 10)), (at(5, 11, 0), at(5, 12, 0)), (at(5, 13, 0), at(5, 13, 5))] {
            let id = open_session(&c, app, s, None).unwrap();
            close_session(&mut c, &tz(), id, e).unwrap();
        }
        let (ms, n, longest): (i64, i64, i64) = c
            .query_row("SELECT ms, sessions, longest_ms FROM daily_app WHERE day='2026-03-05'", [], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .unwrap();
        assert_eq!((ms, n, longest), (75 * 60_000, 3, 60 * 60_000));
    }
}
