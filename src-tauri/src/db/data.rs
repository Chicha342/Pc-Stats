//! Export (JSON / CSV), import (merge), deleting history, backups and restore.

use std::collections::HashMap;
use std::fmt::Write as _;
use std::path::{Path, PathBuf};

use anyhow::{bail, ensure, Context, Result};
use chrono::{NaiveDate, TimeZone};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::{music, sites, store};
use crate::core::time;

pub const FORMAT: &str = "pc-stats";
pub const VERSION: u32 = 1;

#[derive(Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Export {
    pub format: String,
    pub version: u32,
    pub exported_at: i64,
    pub categories: Vec<ExCategory>,
    pub apps: Vec<ExApp>,
    /// [app id, start ms, end ms, title]
    pub sessions: Vec<(i64, i64, i64, Option<String>)>,
    pub sites: Vec<ExSite>,
    /// [site id, start ms, end ms, browser]
    pub site_sessions: Vec<(i64, i64, i64, Option<String>)>,
    pub tracks: Vec<ExTrack>,
    /// [track id, source, start ms, end ms, listened ms]
    pub plays: Vec<(i64, String, i64, i64, i64)>,
    /// [ts ms, kind]
    pub events: Vec<(i64, String)>,
    pub goals: Vec<ExGoal>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ExCategory {
    pub key: String,
    pub name: Option<String>,
    pub color: String,
    pub productivity: i64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExApp {
    pub id: i64,
    pub exe_path: String,
    pub display_name: String,
    pub alias: Option<String>,
    pub category: Option<String>,
    #[serde(default)]
    pub is_game: i64,
    pub game_source: Option<String>,
    #[serde(default)]
    pub ignored: bool,
    #[serde(default)]
    pub completed_at: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExSite {
    pub id: i64,
    pub domain: String,
    pub alias: Option<String>,
    pub category: Option<String>,
    #[serde(default)]
    pub ignored: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExTrack {
    pub id: i64,
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: String,
    pub duration_ms: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExGoal {
    pub kind: String,
    pub scope: String,
    /// Category key, app exe path or site domain; None for "total".
    pub target: Option<String>,
    pub minutes: i64,
    pub weekdays: i64,
    pub notify: bool,
    pub enabled: bool,
    pub created_ms: i64,
}

fn all<T>(conn: &Connection, sql: &str, f: impl FnMut(&rusqlite::Row) -> rusqlite::Result<T>) -> Result<Vec<T>> {
    let mut st = conn.prepare(sql)?;
    let rows = st.query_map([], f)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn export(conn: &Connection, now_ms: i64) -> Result<Export> {
    Ok(Export {
        format: FORMAT.into(),
        version: VERSION,
        exported_at: now_ms,
        categories: all(conn, "SELECT key, name, color, productivity FROM categories ORDER BY sort, id", |r| {
            Ok(ExCategory { key: r.get(0)?, name: r.get(1)?, color: r.get(2)?, productivity: r.get(3)? })
        })?,
        apps: all(
            conn,
            "SELECT a.id, a.exe_path, a.display_name, a.alias, c.key, a.is_game, a.game_source, a.ignored, a.completed_at
             FROM apps a LEFT JOIN categories c ON c.id = a.category_id ORDER BY a.id",
            |r| {
                Ok(ExApp {
                    id: r.get(0)?,
                    exe_path: r.get(1)?,
                    display_name: r.get(2)?,
                    alias: r.get(3)?,
                    category: r.get(4)?,
                    is_game: r.get(5)?,
                    game_source: r.get(6)?,
                    ignored: r.get(7)?,
                    completed_at: r.get(8)?,
                })
            },
        )?,
        sessions: all(conn, "SELECT app_id, start_ms, end_ms, title FROM sessions WHERE closed = 1 ORDER BY start_ms", |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?,
        sites: all(
            conn,
            "SELECT s.id, s.domain, s.alias, c.key, s.ignored FROM sites s LEFT JOIN categories c ON c.id = s.category_id ORDER BY s.id",
            |r| Ok(ExSite { id: r.get(0)?, domain: r.get(1)?, alias: r.get(2)?, category: r.get(3)?, ignored: r.get(4)? }),
        )?,
        site_sessions: all(conn, "SELECT site_id, start_ms, end_ms, browser FROM site_sessions ORDER BY start_ms", |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?,
        tracks: all(conn, "SELECT id, title, artist, album, duration_ms FROM tracks ORDER BY id", |r| {
            Ok(ExTrack { id: r.get(0)?, title: r.get(1)?, artist: r.get(2)?, album: r.get(3)?, duration_ms: r.get(4)? })
        })?,
        plays: all(conn, "SELECT track_id, source, start_ms, end_ms, listened_ms FROM plays ORDER BY start_ms", |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?,
        events: all(conn, "SELECT ts_ms, kind FROM system_events ORDER BY ts_ms", |r| Ok((r.get(0)?, r.get(1)?)))?,
        goals: all(
            conn,
            "SELECT g.kind, g.scope,
                    CASE g.scope WHEN 'category' THEN (SELECT key FROM categories WHERE id = g.target_id)
                                 WHEN 'app' THEN (SELECT exe_path FROM apps WHERE id = g.target_id)
                                 WHEN 'site' THEN (SELECT domain FROM sites WHERE id = g.target_id) END,
                    g.minutes, g.weekdays, g.notify, g.enabled, g.created_ms
             FROM goals g ORDER BY g.id",
            |r| {
                Ok(ExGoal {
                    kind: r.get(0)?,
                    scope: r.get(1)?,
                    target: r.get(2)?,
                    minutes: r.get(3)?,
                    weekdays: r.get(4)?,
                    notify: r.get(5)?,
                    enabled: r.get(6)?,
                    created_ms: r.get(7)?,
                })
            },
        )?,
    })
}

#[derive(Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImportStats {
    pub apps: usize,
    pub sessions: usize,
    pub site_sessions: usize,
    pub plays: usize,
    pub goals: usize,
    /// Rows already present (same item and start time) or invalid.
    pub skipped: usize,
}

/// Longest span accepted from a file: one day.
const MAX_SPAN: i64 = 86_400_000;

/// Merge an export into the database. Existing rows win; duplicates are skipped,
/// so importing the same file twice changes nothing.
pub fn import<Tz: TimeZone>(conn: &mut Connection, tz: &Tz, ex: &Export, now_ms: i64) -> Result<ImportStats> {
    ensure!(ex.format == FORMAT, "not a PC Stats export");
    ensure!(ex.version >= 1 && ex.version <= VERSION, "unsupported export version {}", ex.version);
    let ok_span = |s: i64, e: i64| e >= s && e - s <= MAX_SPAN && s > 946_684_800_000 && e <= now_ms + 86_400_000;
    let mut st = ImportStats::default();
    let tx = conn.transaction()?;

    for c in &ex.categories {
        if !(c.key.starts_with("custom-") && c.key.len() <= 40) {
            continue; // built-in ones always exist
        }
        let color = if is_color(&c.color) { c.color.as_str() } else { "#8a93a6" };
        tx.execute(
            "INSERT OR IGNORE INTO categories (key, name, color, productivity, sort) VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(sort), 0) + 1 FROM categories))",
            params![c.key, c.name, color, c.productivity.clamp(-2, 2)],
        )?;
    }
    let cat_id = |key: &Option<String>| -> Result<Option<i64>> {
        Ok(match key {
            Some(k) => tx.query_row("SELECT id FROM categories WHERE key = ?1", [k], |r| r.get(0)).optional()?,
            None => None,
        })
    };

    let mut app_map = HashMap::new();
    for a in &ex.apps {
        if a.exe_path.trim().is_empty() {
            continue;
        }
        let existing: Option<i64> = tx.query_row("SELECT id FROM apps WHERE exe_path = ?1", [&a.exe_path], |r| r.get(0)).optional()?;
        let id = match existing {
            Some(id) => {
                if a.completed_at.is_some() {
                    tx.execute("UPDATE apps SET completed_at = COALESCE(completed_at, ?2) WHERE id = ?1", params![id, a.completed_at])?;
                }
                id
            }
            None => {
                let exe_name = a.exe_path.rsplit(['\\', '/']).next().unwrap_or(&a.exe_path).to_string();
                tx.execute(
                    "INSERT INTO apps (exe_path, exe_name, display_name, alias, category_id, is_game, game_source, ignored, first_seen, last_seen, completed_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10)",
                    params![a.exe_path, exe_name, a.display_name, a.alias, cat_id(&a.category)?, a.is_game.clamp(0, 3), a.game_source, a.ignored, now_ms, a.completed_at],
                )?;
                st.apps += 1;
                tx.last_insert_rowid()
            }
        };
        app_map.insert(a.id, id);
    }
    {
        let mut exists = tx.prepare("SELECT 1 FROM sessions WHERE app_id = ?1 AND start_ms = ?2")?;
        let mut ins = tx.prepare("INSERT INTO sessions (app_id, start_ms, end_ms, title, closed) VALUES (?1, ?2, ?3, ?4, 1)")?;
        for (app, s, e, title) in &ex.sessions {
            match app_map.get(app) {
                Some(&id) if ok_span(*s, *e) && !exists.exists(params![id, s])? => {
                    ins.execute(params![id, s, e, title.as_deref().map(|t| t.chars().take(512).collect::<String>())])?;
                    st.sessions += 1;
                }
                _ => st.skipped += 1,
            }
        }
    }

    let mut site_map = HashMap::new();
    for s in &ex.sites {
        let Some(domain) = crate::core::sites::normalize_domain(&s.domain) else { continue };
        tx.execute(
            "INSERT OR IGNORE INTO sites (domain, alias, category_id, ignored, first_seen, last_seen) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
            params![domain, s.alias, cat_id(&s.category)?, s.ignored, now_ms],
        )?;
        let id: i64 = tx.query_row("SELECT id FROM sites WHERE domain = ?1", [&domain], |r| r.get(0))?;
        site_map.insert(s.id, id);
    }
    {
        let mut exists = tx.prepare("SELECT 1 FROM site_sessions WHERE site_id = ?1 AND start_ms = ?2")?;
        let mut ins = tx.prepare("INSERT INTO site_sessions (site_id, start_ms, end_ms, browser) VALUES (?1, ?2, ?3, ?4)")?;
        for (site, s, e, browser) in &ex.site_sessions {
            match site_map.get(site) {
                Some(&id) if ok_span(*s, *e) && !exists.exists(params![id, s])? => {
                    ins.execute(params![id, s, e, browser])?;
                    st.site_sessions += 1;
                }
                _ => st.skipped += 1,
            }
        }
    }

    let mut track_map = HashMap::new();
    for t in &ex.tracks {
        if t.title.trim().is_empty() {
            continue;
        }
        tx.execute(
            "INSERT OR IGNORE INTO tracks (title, artist, album, duration_ms, first_seen) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![t.title, t.artist, t.album, t.duration_ms, now_ms],
        )?;
        let id: i64 =
            tx.query_row("SELECT id FROM tracks WHERE title = ?1 AND artist = ?2 AND album = ?3", params![t.title, t.artist, t.album], |r| r.get(0))?;
        track_map.insert(t.id, id);
    }
    {
        let mut exists = tx.prepare("SELECT 1 FROM plays WHERE track_id = ?1 AND start_ms = ?2")?;
        let mut ins = tx.prepare("INSERT INTO plays (track_id, source, start_ms, end_ms, listened_ms) VALUES (?1, ?2, ?3, ?4, ?5)")?;
        for (track, source, s, e, listened) in &ex.plays {
            match track_map.get(track) {
                Some(&id) if ok_span(*s, *e) && !exists.exists(params![id, s])? => {
                    ins.execute(params![id, source, s, e, (*listened).clamp(0, e - s)])?;
                    st.plays += 1;
                }
                _ => st.skipped += 1,
            }
        }
    }
    {
        let mut exists = tx.prepare("SELECT 1 FROM system_events WHERE ts_ms = ?1 AND kind = ?2")?;
        let mut ins = tx.prepare("INSERT INTO system_events (ts_ms, kind) VALUES (?1, ?2)")?;
        for (ts, kind) in &ex.events {
            if matches!(kind.as_str(), "start" | "stop" | "boot" | "lock" | "unlock" | "sleep" | "resume") && !exists.exists(params![ts, kind])? {
                ins.execute(params![ts, kind])?;
            }
        }
    }

    for g in &ex.goals {
        let target: Option<i64> = match (g.scope.as_str(), &g.target) {
            ("total", _) => None,
            ("category", Some(k)) => tx.query_row("SELECT id FROM categories WHERE key = ?1", [k], |r| r.get(0)).optional()?,
            ("app", Some(p)) => tx.query_row("SELECT id FROM apps WHERE exe_path = ?1", [p], |r| r.get(0)).optional()?,
            ("site", Some(d)) => tx.query_row("SELECT id FROM sites WHERE domain = ?1", [d], |r| r.get(0)).optional()?,
            _ => continue,
        };
        if g.scope != "total" && target.is_none() {
            continue;
        }
        let dup: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM goals WHERE kind = ?1 AND scope = ?2 AND target_id IS ?3 AND minutes = ?4)",
            params![g.kind, g.scope, target, g.minutes],
            |r| r.get(0),
        )?;
        if dup {
            continue;
        }
        let input = super::goals::GoalInput {
            kind: g.kind.clone(),
            scope: g.scope.clone(),
            target_id: target,
            minutes: g.minutes,
            weekdays: g.weekdays,
            notify: g.notify,
            enabled: g.enabled,
        };
        if super::goals::create(&tx, &input, g.created_ms.min(now_ms)).is_ok() {
            st.goals += 1;
        }
    }
    tx.commit()?;
    rebuild_all(conn, tz)?;
    Ok(st)
}

fn is_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit())
}

pub fn rebuild_all<Tz: TimeZone>(conn: &mut Connection, tz: &Tz) -> Result<()> {
    store::rebuild_aggregates(conn, tz)?;
    sites::rebuild_aggregates(conn, tz)?;
    music::rebuild_aggregates(conn, tz)?;
    Ok(())
}

#[derive(Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeleteStats {
    pub sessions: usize,
    pub site_sessions: usize,
    pub plays: usize,
}

/// Delete history that starts within [from, to] (local days, inclusive); None = everything.
/// Apps, sites, tracks, categories and goals stay. The session being tracked right now is kept.
pub fn delete_history<Tz: TimeZone>(conn: &mut Connection, tz: &Tz, range: Option<(NaiveDate, NaiveDate)>) -> Result<DeleteStats> {
    let (from, to) = match range {
        Some((f, t)) => {
            ensure!(f <= t, "invalid range");
            (time::day_bounds(tz, f).0, time::day_bounds(tz, t).1)
        }
        None => (i64::MIN, i64::MAX),
    };
    let tx = conn.transaction()?;
    let st = DeleteStats {
        sessions: tx.execute("DELETE FROM sessions WHERE closed = 1 AND start_ms >= ?1 AND start_ms < ?2", params![from, to])?,
        site_sessions: tx.execute("DELETE FROM site_sessions WHERE start_ms >= ?1 AND start_ms < ?2", params![from, to])?,
        plays: tx.execute("DELETE FROM plays WHERE start_ms >= ?1 AND start_ms < ?2", params![from, to])?,
    };
    tx.execute("DELETE FROM system_events WHERE ts_ms >= ?1 AND ts_ms < ?2", params![from, to])?;
    super::background::delete(&tx, Some((from, to)))?;
    tx.execute("DELETE FROM goal_alerts", [])?;
    if range.is_none() {
        // Nothing references them any more; drop cached artwork too.
        tx.execute("DELETE FROM tracks WHERE id NOT IN (SELECT track_id FROM plays)", [])?;
    }
    tx.commit()?;
    rebuild_all(conn, tz)?;
    Ok(st)
}

// ---------- CSV ----------

fn csv_field(out: &mut String, s: &str) {
    if s.contains([',', '"', '\n', '\r', ';']) {
        out.push('"');
        out.push_str(&s.replace('"', "\"\""));
        out.push('"');
    } else {
        out.push_str(s);
    }
}

fn csv_row(out: &mut String, fields: &[&str]) {
    for (i, f) in fields.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        csv_field(out, f);
    }
    out.push_str("\r\n");
}

fn local_time<Tz: TimeZone>(tz: &Tz, ms: i64) -> String
where
    Tz::Offset: std::fmt::Display,
{
    tz.timestamp_millis_opt(ms).earliest().map(|d| d.format("%Y-%m-%d %H:%M:%S").to_string()).unwrap_or_default()
}

fn minutes(ms: i64) -> String {
    format!("{:.2}", ms as f64 / 60_000.0)
}

/// Write sessions.csv, daily_apps.csv, sites.csv and music.csv into `dir`. Returns the file paths.
pub fn export_csv<Tz: TimeZone>(conn: &Connection, tz: &Tz, dir: &Path) -> Result<Vec<PathBuf>>
where
    Tz::Offset: std::fmt::Display,
{
    std::fs::create_dir_all(dir).with_context(|| format!("create {}", dir.display()))?;
    let mut files = Vec::new();
    let mut write = |name: &str, body: String| -> Result<()> {
        let p = dir.join(name);
        // BOM so Excel opens UTF-8 (Cyrillic names) correctly.
        std::fs::write(&p, format!("\u{feff}{body}")).with_context(|| format!("write {}", p.display()))?;
        files.push(p);
        Ok(())
    };

    let mut s = String::new();
    csv_row(&mut s, &["start", "end", "minutes", "app", "exe", "category", "window_title"]);
    {
        let mut st = conn.prepare(
            "SELECT s.start_ms, s.end_ms, COALESCE(a.alias, a.display_name), a.exe_name, COALESCE(c.key, ''), COALESCE(s.title, '')
             FROM sessions s JOIN apps a ON a.id = s.app_id LEFT JOIN categories c ON c.id = a.category_id
             WHERE s.closed = 1 ORDER BY s.start_ms",
        )?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let (a, b): (i64, i64) = (r.get(0)?, r.get(1)?);
            let (name, exe, cat, title): (String, String, String, String) = (r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?);
            csv_row(&mut s, &[&local_time(tz, a), &local_time(tz, b), &minutes(b - a), &name, &exe, &cat, &title]);
        }
    }
    write("sessions.csv", s)?;

    let mut s = String::new();
    csv_row(&mut s, &["day", "app", "exe", "category", "minutes", "sessions"]);
    {
        let mut st = conn.prepare(
            "SELECT d.day, COALESCE(a.alias, a.display_name), a.exe_name, COALESCE(c.key, ''), d.ms, d.sessions
             FROM daily_app d JOIN apps a ON a.id = d.app_id LEFT JOIN categories c ON c.id = a.category_id ORDER BY d.day, d.ms DESC",
        )?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let (day, name, exe, cat): (String, String, String, String) = (r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?);
            let (ms, n): (i64, i64) = (r.get(4)?, r.get(5)?);
            csv_row(&mut s, &[&day, &name, &exe, &cat, &minutes(ms), &n.to_string()]);
        }
    }
    write("daily_apps.csv", s)?;

    let mut s = String::new();
    csv_row(&mut s, &["start", "end", "minutes", "domain", "browser"]);
    {
        let mut st = conn.prepare(
            "SELECT ss.start_ms, ss.end_ms, s.domain, COALESCE(ss.browser, '') FROM site_sessions ss JOIN sites s ON s.id = ss.site_id ORDER BY ss.start_ms",
        )?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let (a, b): (i64, i64) = (r.get(0)?, r.get(1)?);
            let (d, br): (String, String) = (r.get(2)?, r.get(3)?);
            csv_row(&mut s, &[&local_time(tz, a), &local_time(tz, b), &minutes(b - a), &d, &br]);
        }
    }
    write("sites.csv", s)?;

    let mut s = String::new();
    csv_row(&mut s, &["start", "end", "listened_minutes", "title", "artist", "album", "player"]);
    {
        let mut st = conn.prepare(
            "SELECT p.start_ms, p.end_ms, p.listened_ms, t.title, t.artist, t.album, p.source FROM plays p JOIN tracks t ON t.id = p.track_id ORDER BY p.start_ms",
        )?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let (a, b, l): (i64, i64, i64) = (r.get(0)?, r.get(1)?, r.get(2)?);
            let (t, ar, al, src): (String, String, String, String) = (r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?);
            csv_row(&mut s, &[&local_time(tz, a), &local_time(tz, b), &minutes(l), &t, &ar, &al, &music_source(&src)]);
        }
    }
    write("music.csv", s)?;
    Ok(files)
}

fn music_source(src: &str) -> String {
    crate::core::music::source_name(src)
}

// ---------- backups ----------

/// Consistent copy of a live database (works while other connections write).
pub fn backup_to(conn: &Connection, dest: &Path) -> Result<()> {
    if dest.exists() {
        std::fs::remove_file(dest).with_context(|| format!("replace {}", dest.display()))?;
    }
    conn.execute("VACUUM INTO ?1", [dest.to_string_lossy()])?;
    Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub modified_ms: i64,
}

pub fn list_backups(dir: &Path) -> Vec<BackupInfo> {
    let mut out: Vec<BackupInfo> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().ends_with(".sqlite"))
        .filter_map(|e| {
            let m = e.metadata().ok()?;
            let modified_ms = m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as i64;
            Some(BackupInfo { path: e.path().to_string_lossy().into(), name: e.file_name().to_string_lossy().into(), size: m.len(), modified_ms })
        })
        .collect();
    out.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    out
}

const AUTO_KEEP: usize = 5;
const AUTO_EVERY_MS: i64 = 7 * 86_400_000;

/// Weekly automatic backup into `dir`, keeping the newest few. Returns the new file, if one was made.
pub fn auto_backup<Tz: TimeZone>(conn: &Connection, tz: &Tz, dir: &Path, now_ms: i64) -> Result<Option<PathBuf>> {
    std::fs::create_dir_all(dir)?;
    let autos: Vec<BackupInfo> = list_backups(dir).into_iter().filter(|b| b.name.starts_with("auto-")).collect();
    if autos.first().is_some_and(|b| now_ms - b.modified_ms < AUTO_EVERY_MS) {
        return Ok(None);
    }
    let path = dir.join(format!("auto-{}.sqlite", time::day_key(time::local_day(tz, now_ms))));
    backup_to(conn, &path)?;
    for old in list_backups(dir).into_iter().filter(|b| b.name.starts_with("auto-")).skip(AUTO_KEEP) {
        let _ = std::fs::remove_file(&old.path);
    }
    Ok(Some(path))
}

/// Check that a file is a PC Stats database this version can open.
pub fn check_backup(path: &Path, max_version: usize) -> Result<()> {
    let c = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)
        .with_context(|| format!("open {}", path.display()))?;
    let v: i64 = c.query_row("PRAGMA user_version", [], |r| r.get(0)).context("not a database")?;
    if v < 1 || v as usize > max_version {
        bail!("unsupported database version {v}");
    }
    let ok: String = c.query_row("PRAGMA quick_check", [], |r| r.get(0))?;
    ensure!(ok == "ok", "database is damaged: {ok}");
    c.query_row("SELECT COUNT(*) FROM apps", [], |r| r.get::<_, i64>(0)).context("not a PC Stats database")?;
    Ok(())
}

/// Put a staged restore in place. Called before the database is opened at startup.
pub fn apply_pending_restore(db_path: &Path) -> Result<bool> {
    let staged = db_path.with_extension("restore");
    if !staged.exists() {
        return Ok(false);
    }
    for ext in ["sqlite-wal", "sqlite-shm"] {
        let _ = std::fs::remove_file(db_path.with_extension(ext));
    }
    if db_path.exists() {
        std::fs::remove_file(db_path)?;
    }
    std::fs::rename(&staged, db_path)?;
    Ok(true)
}

/// Short human summary for the UI (counts of the main tables).
pub fn counts(conn: &Connection) -> Result<String> {
    let mut s = String::new();
    for t in ["apps", "sessions", "sites", "site_sessions", "tracks", "plays", "goals"] {
        let n: i64 = conn.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get(0))?;
        let _ = write!(s, "{t}={n} ");
    }
    Ok(s.trim_end().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{demo, goals};
    use chrono::FixedOffset;

    fn sample() -> (Connection, FixedOffset, i64) {
        let tz = FixedOffset::east_opt(3 * 3600).unwrap();
        let now = tz.with_ymd_and_hms(2026, 12, 10, 18, 0, 0).unwrap().timestamp_millis();
        let mut c = crate::db::open_in_memory().unwrap();
        demo::generate(&mut c, &tz, now, 20, demo::DEMO_SEED).unwrap();
        (c, tz, now)
    }

    fn total(c: &Connection, t: &str) -> i64 {
        c.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get(0)).unwrap()
    }

    #[test]
    fn export_import_roundtrip_and_idempotent() {
        let (src, tz, now) = sample();
        let ex = export(&src, now).unwrap();
        let json = serde_json::to_string(&ex).unwrap();
        let back: Export = serde_json::from_str(&json).unwrap();

        let mut dst = crate::db::open_in_memory().unwrap();
        let st = import(&mut dst, &tz, &back, now).unwrap();
        assert_eq!(st.sessions as i64, total(&src, "sessions"));
        assert_eq!(st.site_sessions as i64, total(&src, "site_sessions"));
        assert_eq!(st.plays as i64, total(&src, "plays"));
        assert_eq!(st.goals as i64, total(&src, "goals"));
        assert_eq!(st.skipped, 0);
        let sum = |c: &Connection, sql: &str| -> i64 { c.query_row(sql, [], |r| r.get(0)).unwrap() };
        for sql in ["SELECT SUM(ms) FROM daily_app", "SELECT SUM(ms) FROM daily_site", "SELECT SUM(ms) FROM daily_music", "SELECT SUM(ms) FROM daily_hour"] {
            assert_eq!(sum(&src, sql), sum(&dst, sql), "{sql}");
        }
        // Goals point at the same things.
        let a = goals::statuses(&src, &tz, now, None).unwrap();
        let b = goals::statuses(&dst, &tz, now, None).unwrap();
        assert_eq!(a.iter().map(|g| (g.today_ms, g.target_name.clone())).collect::<Vec<_>>(), b.iter().map(|g| (g.today_ms, g.target_name.clone())).collect::<Vec<_>>());

        let again = import(&mut dst, &tz, &back, now).unwrap();
        assert_eq!(again, ImportStats { skipped: st.sessions + st.site_sessions + st.plays, ..Default::default() });
    }

    #[test]
    fn import_rejects_foreign_and_bad_rows() {
        let tz = FixedOffset::east_opt(0).unwrap();
        let mut c = crate::db::open_in_memory().unwrap();
        assert!(import(&mut c, &tz, &Export::default(), 0).is_err());
        let now = 1_800_000_000_000;
        let ex = Export {
            format: FORMAT.into(),
            version: 1,
            apps: vec![ExApp { id: 7, exe_path: r"C:\a\a.exe".into(), display_name: "A".into(), alias: None, category: Some("nope".into()), is_game: 9, game_source: None, ignored: false, completed_at: None }],
            sessions: vec![(7, now - 100, now - 200, None), (7, now - 3 * 86_400_000, now, None), (8, now - 1000, now, None), (7, now - 60_000, now, Some("x".into()))],
            ..Default::default()
        };
        let st = import(&mut c, &tz, &ex, now).unwrap();
        assert_eq!((st.apps, st.sessions, st.skipped), (1, 1, 3));
        assert_eq!(c.query_row("SELECT is_game FROM apps", [], |r| r.get::<_, i64>(0)).unwrap(), 3);
    }

    #[test]
    fn delete_range_and_all() {
        let (mut c, tz, _) = sample();
        let before = total(&c, "sessions");
        let day = NaiveDate::from_ymd_opt(2026, 12, 9).unwrap();
        let st = delete_history(&mut c, &tz, Some((day, day))).unwrap();
        assert!(st.sessions > 0 && st.site_sessions > 0);
        assert_eq!(total(&c, "sessions"), before - st.sessions as i64);
        let left: i64 = c.query_row("SELECT COUNT(*) FROM daily_app WHERE day = '2026-12-09'", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
        assert!(total(&c, "daily_app") > 0);

        delete_history(&mut c, &tz, None).unwrap();
        for t in ["sessions", "daily_app", "daily_hour", "site_sessions", "daily_site", "plays", "daily_music", "tracks"] {
            assert_eq!(total(&c, t), 0, "{t}");
        }
        assert!(total(&c, "apps") > 0 && total(&c, "goals") > 0, "settings-like rows stay");
    }

    #[test]
    fn csv_escaping_and_files() {
        let mut s = String::new();
        csv_row(&mut s, &["a", "b,c", "say \"hi\"", "ok"]);
        assert_eq!(s, "a,\"b,c\",\"say \"\"hi\"\"\",ok\r\n");
        let (c, tz, _) = sample();
        let dir = std::env::temp_dir().join(format!("pcstats-csv-{}", std::process::id()));
        let files = export_csv(&c, &tz, &dir).unwrap();
        assert_eq!(files.len(), 4);
        let sessions = std::fs::read_to_string(&files[0]).unwrap();
        assert!(sessions.starts_with("\u{feff}start,end,minutes"));
        assert!(sessions.lines().count() as i64 > total(&c, "sessions"));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn backup_check_and_restore() {
        let (c, tz, now) = sample();
        let dir = std::env::temp_dir().join(format!("pcstats-bak-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let made = auto_backup(&c, &tz, &dir, now).unwrap().unwrap();
        assert!(auto_backup(&c, &tz, &dir, now + 1000).unwrap().is_none(), "weekly");
        check_backup(&made, 99).unwrap();
        assert!(check_backup(&made, 1).is_err(), "newer than the app");
        let junk = dir.join("junk.sqlite");
        std::fs::write(&junk, b"hello").unwrap();
        assert!(check_backup(&junk, 99).is_err());

        // Staged restore replaces the database file.
        let db = dir.join("pcstats.sqlite");
        std::fs::write(&db, b"old").unwrap();
        std::fs::copy(&made, db.with_extension("restore")).unwrap();
        assert!(apply_pending_restore(&db).unwrap());
        assert!(!apply_pending_restore(&db).unwrap());
        let r = crate::db::open(&db).unwrap();
        assert_eq!(total(&r, "sessions"), total(&c, "sessions"));
        drop(r);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
