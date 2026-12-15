//! User settings, stored as one JSON document in the `settings` table.

use anyhow::Result;
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// Idle threshold before time stops counting.
    pub afk_threshold_secs: u32,
    pub paused: bool,
    /// Store window titles (privacy switch).
    pub track_titles: bool,
    /// Don't go AFK while a fullscreen app (game, video) is in front.
    pub keep_active_fullscreen: bool,
    /// Extra stats: unlock count, uptime, most active hour.
    pub extra_stats: bool,
    /// Show generated demo data instead of real data (tracking continues).
    pub demo_mode: bool,
    /// Count music from Windows media sessions.
    pub track_music: bool,
    /// Include media sessions of browsers (YouTube etc. may count as music).
    pub music_browsers: bool,
    /// Secret shared with the browser extension (generated on first start).
    pub extension_token: String,
    /// Show Windows notifications for goals and limits.
    pub notifications: bool,
    /// UI language (ru / uk / en), mirrored here for the tray and notifications.
    pub language: String,
    /// Weekly automatic backup into the app's backups folder (keeps 5).
    pub auto_backup: bool,
    /// Autostart was set up once (release builds turn it on at first launch).
    pub autostart_initialized: bool,
    /// Ask GitHub for a newer release at start and once a day (only the version, nothing is sent).
    pub check_updates: bool,
    /// Idle time stays in the app's time (sessions are not cut at the AFK
    /// threshold); AFK periods are still recorded for "away from PC".
    pub afk_keeps_time: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { afk_threshold_secs: 180, paused: false, track_titles: true, keep_active_fullscreen: true, extra_stats: true, demo_mode: false, track_music: true, music_browsers: true, extension_token: String::new(), notifications: true, language: "ru".into(), auto_backup: true, autostart_initialized: false, check_updates: true, afk_keeps_time: false }
    }
}

const KEY: &str = "app";

pub fn load(conn: &Connection) -> Result<Settings> {
    let raw: Option<String> =
        conn.query_row("SELECT value FROM settings WHERE key = ?1", [KEY], |r| r.get(0)).optional()?;
    Ok(raw.and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default())
}

pub fn save(conn: &Connection, s: &Settings) -> Result<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        rusqlite::params![KEY, serde_json::to_string(s)?],
    )?;
    Ok(())
}

const UI_KEY: &str = "ui";

/// UI preferences: opaque JSON owned by the frontend (src/lib/prefs.ts).
pub fn load_ui(conn: &Connection) -> Result<Option<String>> {
    Ok(conn.query_row("SELECT value FROM settings WHERE key = ?1", [UI_KEY], |r| r.get(0)).optional()?)
}

pub fn save_ui(conn: &Connection, json: &str) -> Result<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [UI_KEY, json],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn ui_prefs_do_not_touch_settings() {
        let c = crate::db::open_in_memory().unwrap();
        assert_eq!(super::load_ui(&c).unwrap(), None);
        super::save_ui(&c, "a").unwrap();
        super::save_ui(&c, "b").unwrap();
        assert_eq!(super::load_ui(&c).unwrap().as_deref(), Some("b"));
        assert_eq!(super::load(&c).unwrap(), super::Settings::default());
    }

    #[test]
    fn roundtrip_and_defaults() {
        let c = crate::db::open_in_memory().unwrap();
        assert_eq!(super::load(&c).unwrap(), super::Settings::default());
        let s = super::Settings { afk_threshold_secs: 300, paused: true, ..Default::default() };
        super::save(&c, &s).unwrap();
        assert_eq!(super::load(&c).unwrap(), s);
    }
}
