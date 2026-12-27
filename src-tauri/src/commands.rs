//! Tauri commands invoked from the UI.

use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};

use anyhow::Result;
use chrono::{Local, Utc};
use rusqlite::{Connection, OptionalExtension};
use tauri::{AppHandle, Emitter, State};

use crate::core::time;
use crate::db::apps::{self, AppDetail, AppPatch, AppsSummary, Category, DayRange};
use crate::db::queries::{self, LiveSession, Overview};
use crate::db::{self, demo};
use crate::settings::{self, Settings};
use crate::tracker::Shared;

pub struct AppState {
    /// Read/settings connection to the real database (the tracker has its own writer).
    pub real: Mutex<Connection>,
    /// Lazily generated demo database.
    pub demo: Mutex<Option<Connection>>,
    pub demo_path: PathBuf,
    pub shared: Arc<Shared>,
    pub db_path: PathBuf,
    pub backup_dir: PathBuf,
}

type CmdResult<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

impl AppState {
    fn is_demo(&self) -> bool {
        self.shared.settings.read().unwrap().demo_mode
    }

    /// Run a read against the active database (demo or real + live session).
    pub fn read<T>(&self, f: impl FnOnce(&Connection, Option<LiveSession>) -> Result<T>) -> CmdResult<T> {
        if self.is_demo() {
            let g = self.demo.lock().unwrap();
            if let Some(c) = g.as_ref() {
                return f(c, None).map_err(err);
            }
        }
        let live = *self.shared.live.lock().unwrap();
        let c = self.real.lock().unwrap();
        f(&c, live).map_err(err)
    }

    /// Run a write against the active database (demo or real).
    pub fn write<T>(&self, f: impl FnOnce(&mut Connection) -> Result<T>) -> CmdResult<T> {
        if self.is_demo() {
            let mut g = self.demo.lock().unwrap();
            if let Some(c) = g.as_mut() {
                return f(c).map_err(err);
            }
        }
        let mut c = self.real.lock().unwrap();
        f(&mut c).map_err(err)
    }

    /// Make sure the demo database exists and is current (regenerated daily so "today" has data).
    pub fn ensure_demo(&self, force: bool) -> Result<()> {
        let today = format!("{}#{}", time::day_key(time::local_day(&Local, Utc::now().timestamp_millis())), demo::DEMO_VERSION);
        let mut guard = self.demo.lock().unwrap();
        if !force {
            if let Some(c) = guard.as_ref() {
                let day: Option<String> =
                    c.query_row("SELECT value FROM settings WHERE key = 'demo_day'", [], |r| r.get(0)).optional()?;
                if day.as_deref() == Some(today.as_str()) {
                    return Ok(());
                }
            } else if self.demo_path.exists() {
                let c = db::open(&self.demo_path)?;
                let day: Option<String> =
                    c.query_row("SELECT value FROM settings WHERE key = 'demo_day'", [], |r| r.get(0)).optional()?;
                if day.as_deref() == Some(today.as_str()) {
                    *guard = Some(c);
                    return Ok(());
                }
            }
        }
        *guard = None;
        for suffix in ["", "-wal", "-shm"] {
            let p = PathBuf::from(format!("{}{}", self.demo_path.display(), suffix));
            let _ = std::fs::remove_file(p);
        }
        let mut c = db::open(&self.demo_path)?;
        let s = demo::generate(&mut c, &Local, Utc::now().timestamp_millis(), 365, demo::DEMO_SEED)?;
        c.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('demo_day', ?1)", [&today])?;
        log::info!("demo data generated: {} days, {} sessions", s.days, s.sessions);
        *guard = Some(c);
        Ok(())
    }
}

#[tauri::command]
pub fn get_overview(state: State<'_, AppState>) -> CmdResult<Overview> {
    state.read(|c, live| queries::overview(c, &Local, Utc::now().timestamp_millis(), live))
}

#[tauri::command]
pub fn get_apps(state: State<'_, AppState>, range: DayRange) -> CmdResult<AppsSummary> {
    state.read(|c, live| apps::summary(c, &Local, &range, live))
}

#[tauri::command]
pub fn get_app_detail(state: State<'_, AppState>, id: i64, range: DayRange) -> CmdResult<Option<AppDetail>> {
    state.read(|c, live| apps::detail(c, &Local, id, &range, live))
}

#[tauri::command]
pub fn get_categories(state: State<'_, AppState>) -> CmdResult<Vec<Category>> {
    state.read(|c, _| apps::categories(c))
}

#[tauri::command]
pub fn update_app(state: State<'_, AppState>, id: i64, patch: AppPatch) -> CmdResult<()> {
    state.read(|c, _| apps::update_app(c, id, &patch))?;
    if !state.is_demo() {
        state.shared.apps_dirty.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Settings {
    state.shared.settings.read().unwrap().clone()
}

#[tauri::command]
pub async fn update_settings(app: AppHandle, state: State<'_, AppState>, settings: Settings) -> CmdResult<Settings> {
    apply_settings(&app, &state, settings)
}

pub fn apply_settings(app: &AppHandle, state: &AppState, settings: Settings) -> CmdResult<Settings> {
    let mut s = settings;
    s.afk_threshold_secs = s.afk_threshold_secs.clamp(30, 3600);
    // The token only changes through regenerate_extension_token.
    s.extension_token = state.shared.settings.read().unwrap().extension_token.clone();
    // These only change through their own commands.
    s.language = state.shared.settings.read().unwrap().language.clone();
    s.autostart_initialized = state.shared.settings.read().unwrap().autostart_initialized;
    if s.demo_mode {
        state.ensure_demo(false).map_err(err)?;
    }
    settings::save(&state.real.lock().unwrap(), &s).map_err(err)?;
    *state.shared.settings.write().unwrap() = s.clone();
    crate::tray::sync_paused(app, s.paused);
    let _ = app.emit("data-changed", ());
    Ok(s)
}

/// Look of the app (theme, design…) as the UI wrote it; None until the first save.
#[tauri::command]
pub async fn get_ui_prefs(state: State<'_, AppState>) -> CmdResult<Option<String>> {
    settings::load_ui(&state.real.lock().unwrap()).map_err(err)
}

#[tauri::command]
pub async fn set_ui_prefs(app: AppHandle, state: State<'_, AppState>, prefs: String) -> CmdResult<()> {
    settings::save_ui(&state.real.lock().unwrap(), &prefs).map_err(err)?;
    crate::app_icon::apply(&app, Some(&prefs));
    Ok(())
}

#[tauri::command]
pub async fn regenerate_demo(app: AppHandle, state: State<'_, AppState>) -> CmdResult<()> {
    state.ensure_demo(true).map_err(err)?;
    let _ = app.emit("data-changed", ());
    Ok(())
}

#[tauri::command]
pub fn get_games(state: State<'_, AppState>, range: DayRange) -> CmdResult<crate::db::games::GamesSummary> {
    state.read(|c, live| crate::db::games::summary(c, &Local, &range, live))
}

/// Count an app's time whenever its process runs (e.g. a music player in the tray).
#[tauri::command]
pub fn set_app_background(app: AppHandle, state: State<'_, AppState>, id: i64, on: bool) -> CmdResult<()> {
    state.read(|c, _| crate::db::background::set_track_background(c, id, on))?;
    if !state.is_demo() {
        state.shared.apps_dirty.store(true, Ordering::Relaxed);
    }
    let _ = app.emit("data-changed", ());
    Ok(())
}

/// Manually mark / unmark an app as a game (sticks over auto-detection).
#[tauri::command]
pub fn set_game(app: AppHandle, state: State<'_, AppState>, id: i64, is_game: bool) -> CmdResult<()> {
    state.read(|c, _| crate::db::store::set_game_by_user(c, id, is_game))?;
    let _ = app.emit("data-changed", ());
    Ok(())
}

#[tauri::command]
pub fn set_game_completed(app: AppHandle, state: State<'_, AppState>, id: i64, completed: bool) -> CmdResult<()> {
    let now = chrono::Utc::now().timestamp_millis();
    state.read(|c, _| crate::db::store::set_completed(c, id, completed, now))?;
    let _ = app.emit("data-changed", ());
    Ok(())
}

#[tauri::command]
pub fn get_sites(state: State<'_, AppState>, range: DayRange) -> CmdResult<crate::db::sites::SitesSummary> {
    state.read(|c, _| crate::db::sites::summary(c, &Local, &range))
}

#[tauri::command]
pub fn set_site_ignored(app: AppHandle, state: State<'_, AppState>, id: i64, ignored: bool) -> CmdResult<()> {
    state.read(|c, _| crate::db::sites::set_ignored(c, id, ignored))?;
    let _ = app.emit("data-changed", ());
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionStatus {
    pub token: String,
    pub port: u16,
    /// Last request from the extension (0 = never since app start).
    pub last_seen: i64,
    pub browser: String,
    pub error: Option<String>,
    /// Any site data ever recorded in the real database.
    pub has_data: bool,
}

#[tauri::command]
pub fn get_extension_status(state: State<'_, AppState>) -> CmdResult<ExtensionStatus> {
    let ext = state.shared.ext.lock().unwrap().clone();
    let has_data = crate::db::sites::has_any(&state.real.lock().unwrap()).map_err(err)?;
    Ok(ExtensionStatus {
        token: state.shared.settings.read().unwrap().extension_token.clone(),
        port: crate::bridge::PORT,
        last_seen: ext.last_seen,
        browser: ext.browser,
        error: ext.error,
        has_data,
    })
}

/// New token: the extension must be given the new one (old one stops working).
#[tauri::command]
pub fn regenerate_extension_token(state: State<'_, AppState>) -> CmdResult<String> {
    let mut s = state.shared.settings.read().unwrap().clone();
    s.extension_token = crate::bridge::new_token();
    settings::save(&state.real.lock().unwrap(), &s).map_err(err)?;
    *state.shared.settings.write().unwrap() = s.clone();
    Ok(s.extension_token)
}

/// Browser extension files, compiled into the exe so a single portable exe is enough.
const EXTENSION_FILES: &[(&str, &[u8])] = &[
    ("manifest.json", include_bytes!("../../extension/manifest.json")),
    ("background.js", include_bytes!("../../extension/background.js")),
    ("options.html", include_bytes!("../../extension/options.html")),
    ("options.css", include_bytes!("../../extension/options.css")),
    ("options.js", include_bytes!("../../extension/options.js")),
    ("icons/icon-32.png", include_bytes!("../../extension/icons/icon-32.png")),
    ("icons/icon-128.png", include_bytes!("../../extension/icons/icon-128.png")),
];

/// Writes the bundled extension files into `dir`.
pub fn write_extension(dir: &std::path::Path) -> std::io::Result<()> {
    for (name, bytes) in EXTENSION_FILES {
        let path = dir.join(name);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(&path, bytes)?;
    }
    Ok(())
}

/// Explorer on Windows, Finder / the default browser on macOS.
const OPENER: &str = if cfg!(target_os = "macos") { "open" } else { "explorer" };

/// Show a folder with the file selected.
fn reveal(path: &str) {
    let mut c = std::process::Command::new(OPENER);
    #[cfg(target_os = "macos")]
    c.args(["-R", path]);
    #[cfg(not(target_os = "macos"))]
    c.arg(format!("/select,{path}"));
    let _ = c.spawn();
}

/// Unpack the extension next to the database (refreshing it on every call, so app
/// updates also update the extension) and open the folder to "Load unpacked" it.
#[tauri::command]
pub fn open_extension_folder(state: State<'_, AppState>) -> CmdResult<String> {
    let dir = state.db_path.parent().ok_or_else(|| "no data dir".to_string())?.join("extension");
    write_extension(&dir).map_err(err)?;
    let shown = dir.to_string_lossy().to_string();
    std::process::Command::new(OPENER).arg(&shown).spawn().map_err(err)?;
    Ok(shown)
}

#[tauri::command]
pub fn get_music(state: State<'_, AppState>, range: DayRange) -> CmdResult<crate::db::music::MusicSummary> {
    let demo = state.shared.settings.read().unwrap().demo_mode;
    let np = if demo { None } else { state.shared.music.lock().unwrap().clone() };
    state.read(|c, _| crate::db::music::summary(c, &range, np))
}

#[tauri::command]
pub fn get_music_artist(state: State<'_, AppState>, range: DayRange, name: String) -> CmdResult<crate::db::music::ArtistDetail> {
    state.read(|c, _| crate::db::music::artist(c, &Local, &range, &name))
}

#[tauri::command]
pub fn get_report(state: State<'_, AppState>, range: DayRange) -> CmdResult<crate::db::reports::Report> {
    state.read(|c, live| crate::db::reports::report(c, &Local, &range, live))
}

#[tauri::command]
pub fn get_calendar(state: State<'_, AppState>, year: i32) -> CmdResult<Vec<crate::db::apps::DayPoint>> {
    state.read(|c, _| crate::db::reports::calendar(c, year))
}

#[tauri::command]
pub fn get_years(state: State<'_, AppState>) -> CmdResult<Vec<i32>> {
    state.read(|c, _| crate::db::reports::years(c))
}

#[tauri::command]
pub fn get_timeline(state: State<'_, AppState>, day: String) -> CmdResult<crate::db::reports::Timeline> {
    state.read(|c, live| crate::db::reports::timeline(c, &Local, &day, live))
}

/// Save a PNG (base64, from the Wrapped export) to Pictures\PC Stats and show it in Explorer.
#[tauri::command]
pub async fn save_png(app: AppHandle, name: String, data: String) -> CmdResult<String> {
    use base64::Engine;
    use tauri::Manager;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data.trim_start_matches("data:image/png;base64,")).map_err(err)?;
    if bytes.len() > 40 * 1024 * 1024 || !bytes.starts_with(b"\x89PNG") {
        return Err("not a PNG".into());
    }
    let safe: String = name.chars().filter(|c| c.is_alphanumeric() || matches!(c, '-' | '_')).take(60).collect();
    let dir = app.path().picture_dir().map_err(err)?.join("PC Stats");
    std::fs::create_dir_all(&dir).map_err(err)?;
    let path = dir.join(format!("{}.png", if safe.is_empty() { "pc-stats".into() } else { safe }));
    std::fs::write(&path, bytes).map_err(err)?;
    let shown = path.to_string_lossy().to_string();
    reveal(&shown);
    Ok(shown)
}

// ---------- goals, limits, productivity ----------

use crate::db::goals::{self, GoalInput, GoalStatus, Productivity, Targets};

#[tauri::command]
pub fn get_goals(state: State<'_, AppState>) -> CmdResult<Vec<GoalStatus>> {
    state.read(|c, live| goals::statuses(c, &Local, Utc::now().timestamp_millis(), live))
}

#[tauri::command]
pub fn create_goal(app: AppHandle, state: State<'_, AppState>, goal: GoalInput) -> CmdResult<i64> {
    let id = state.read(|c, _| goals::create(c, &goal, Utc::now().timestamp_millis()))?;
    let _ = app.emit("data-changed", ());
    Ok(id)
}

#[tauri::command]
pub fn update_goal(app: AppHandle, state: State<'_, AppState>, id: i64, goal: GoalInput) -> CmdResult<()> {
    state.read(|c, _| goals::update(c, id, &goal))?;
    let _ = app.emit("data-changed", ());
    Ok(())
}

#[tauri::command]
pub fn delete_goal(app: AppHandle, state: State<'_, AppState>, id: i64) -> CmdResult<()> {
    state.read(|c, _| goals::delete(c, id))?;
    let _ = app.emit("data-changed", ());
    Ok(())
}

#[tauri::command]
pub fn get_goal_targets(state: State<'_, AppState>) -> CmdResult<Targets> {
    state.read(|c, _| goals::targets(c))
}

#[tauri::command]
pub fn get_productivity(state: State<'_, AppState>, range: DayRange) -> CmdResult<Productivity> {
    state.read(|c, live| goals::productivity(c, &Local, &range, live))
}

/// The UI language, mirrored for the tray menu and notifications.
#[tauri::command]
pub fn set_language(app: AppHandle, state: State<'_, AppState>, language: String) -> CmdResult<()> {
    if !matches!(language.as_str(), "ru" | "uk" | "en") {
        return Err("unknown language".into());
    }
    let mut s = state.shared.settings.read().unwrap().clone();
    if s.language == language {
        return Ok(());
    }
    s.language = language;
    settings::save(&state.real.lock().unwrap(), &s).map_err(err)?;
    *state.shared.settings.write().unwrap() = s;
    crate::tray::relabel(&app);
    Ok(())
}

pub fn notify(app: &AppHandle, title: &str, body: &str) {
    use tauri_plugin_notification::NotificationExt;
    if let Err(e) = app.notification().builder().title(title).body(body).show() {
        log::error!("notification: {e}");
    }
}

/// Settings → "Show a test notification".
#[tauri::command]
pub fn test_notification(app: AppHandle, state: State<'_, AppState>) {
    use crate::core::text::{alert, Lang};
    let lang = Lang::parse(&state.shared.settings.read().unwrap().language);
    let a = goals::Alert { goal_id: 0, kind: "limit".into(), scope: "total".into(), target_name: None, target_key: None, level: 80, minutes: 120, today_ms: 96 * 60_000 };
    let (title, body) = alert(lang, &a);
    notify(&app, &title, &body);
}

// ---------- data: export / import / delete / backups ----------

use crate::db::data;
use tauri_plugin_dialog::DialogExt;

fn today_key() -> String {
    time::day_key(time::local_day(&Local, Utc::now().timestamp_millis()))
}

fn picked(p: Option<tauri_plugin_dialog::FilePath>) -> CmdResult<Option<PathBuf>> {
    p.map(|p| p.into_path().map_err(err)).transpose()
}

/// Ask for a file name and write everything as JSON. None = cancelled.
#[tauri::command]
pub async fn export_json(app: AppHandle, state: State<'_, AppState>) -> CmdResult<Option<String>> {
    let Some(path) = picked(
        app.dialog().file().add_filter("JSON", &["json"]).set_file_name(format!("pc-stats-{}.json", today_key())).blocking_save_file(),
    )?
    else {
        return Ok(None);
    };
    let ex = state.read(|c, _| data::export(c, Utc::now().timestamp_millis()))?;
    let f = std::fs::File::create(&path).map_err(err)?;
    serde_json::to_writer(std::io::BufWriter::new(f), &ex).map_err(err)?;
    Ok(Some(path.to_string_lossy().into()))
}

/// Ask for a folder and write the CSV files into a new subfolder.
#[tauri::command]
pub async fn export_csv(app: AppHandle, state: State<'_, AppState>) -> CmdResult<Option<String>> {
    let Some(dir) = picked(app.dialog().file().blocking_pick_folder())? else { return Ok(None) };
    let dir = dir.join(format!("PC Stats CSV {}", today_key()));
    state.read(|c, _| data::export_csv(c, &Local, &dir))?;
    let _ = std::process::Command::new(OPENER).arg(&dir).spawn();
    Ok(Some(dir.to_string_lossy().into()))
}

const MAX_IMPORT: u64 = 1024 * 1024 * 1024;

/// Merge a JSON export into the active database.
#[tauri::command]
pub async fn import_json(app: AppHandle, state: State<'_, AppState>) -> CmdResult<Option<data::ImportStats>> {
    let Some(path) = picked(app.dialog().file().add_filter("JSON", &["json"]).blocking_pick_file())? else { return Ok(None) };
    let len = std::fs::metadata(&path).map_err(err)?.len();
    if len > MAX_IMPORT {
        return Err("file is too large".into());
    }
    let f = std::fs::File::open(&path).map_err(err)?;
    let ex: data::Export = serde_json::from_reader(std::io::BufReader::new(f)).map_err(|e| format!("not a PC Stats export: {e}"))?;
    let st = state.write(|c| data::import(c, &Local, &ex, Utc::now().timestamp_millis()))?;
    state.shared.apps_dirty.store(true, Ordering::Relaxed);
    let _ = app.emit("data-changed", ());
    Ok(Some(st))
}

/// Delete history in a day range (None = everything) from the active database.
#[tauri::command]
pub async fn delete_data(app: AppHandle, state: State<'_, AppState>, range: Option<DayRange>) -> CmdResult<data::DeleteStats> {
    let dates = range.map(|r| r.dates()).transpose().map_err(err)?;
    let st = state.write(|c| data::delete_history(c, &Local, dates))?;
    let _ = app.emit("data-changed", ());
    Ok(st)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Backups {
    pub dir: String,
    pub items: Vec<data::BackupInfo>,
}

#[tauri::command]
pub fn list_backups(state: State<'_, AppState>) -> Backups {
    Backups { dir: state.backup_dir.to_string_lossy().into(), items: data::list_backups(&state.backup_dir) }
}

/// Back up the real database now: into the backups folder, or to a chosen file.
#[tauri::command]
pub async fn backup_now(app: AppHandle, state: State<'_, AppState>, choose: bool) -> CmdResult<Option<String>> {
    let path = if choose {
        match picked(
            app.dialog().file().add_filter("SQLite", &["sqlite"]).set_file_name(format!("pc-stats-{}.sqlite", today_key())).blocking_save_file(),
        )? {
            Some(p) => p,
            None => return Ok(None),
        }
    } else {
        std::fs::create_dir_all(&state.backup_dir).map_err(err)?;
        state.backup_dir.join(format!("manual-{}.sqlite", chrono::Local::now().format("%Y-%m-%d_%H-%M")))
    };
    data::backup_to(&state.real.lock().unwrap(), &path).map_err(err)?;
    Ok(Some(path.to_string_lossy().into()))
}

#[tauri::command]
pub fn open_backups_folder(state: State<'_, AppState>) -> CmdResult<()> {
    std::fs::create_dir_all(&state.backup_dir).map_err(err)?;
    std::process::Command::new(OPENER).arg(&state.backup_dir).spawn().map_err(err)?;
    Ok(())
}

/// Replace the real database with a backup and restart. The current data is saved first
/// as "before-restore-…" in the backups folder.
#[tauri::command]
pub async fn restore_backup(app: AppHandle, state: State<'_, AppState>, path: Option<String>) -> CmdResult<bool> {
    let src = match path {
        Some(p) => PathBuf::from(p),
        None => match picked(app.dialog().file().add_filter("SQLite", &["sqlite", "db"]).set_directory(&state.backup_dir).blocking_pick_file())? {
            Some(p) => p,
            None => return Ok(false),
        },
    };
    data::check_backup(&src, db::schema_version()).map_err(err)?;
    std::fs::create_dir_all(&state.backup_dir).map_err(err)?;
    let safety = state.backup_dir.join(format!("before-restore-{}.sqlite", chrono::Local::now().format("%Y-%m-%d_%H-%M-%S")));
    data::backup_to(&state.real.lock().unwrap(), &safety).map_err(err)?;
    std::fs::copy(&src, state.db_path.with_extension("restore")).map_err(err)?;
    app.request_restart();
    Ok(true)
}

// ---------- categories ----------

#[tauri::command]
pub fn update_category(app: AppHandle, state: State<'_, AppState>, id: i64, patch: apps::CategoryPatch) -> CmdResult<()> {
    state.read(|c, _| apps::update_category(c, id, &patch))?;
    let _ = app.emit("data-changed", ());
    Ok(())
}

#[tauri::command]
pub fn create_category(app: AppHandle, state: State<'_, AppState>, patch: apps::CategoryPatch) -> CmdResult<i64> {
    let id = state.read(|c, _| apps::create_category(c, &patch, Utc::now().timestamp_millis()))?;
    let _ = app.emit("data-changed", ());
    Ok(id)
}

#[tauri::command]
pub fn delete_category(app: AppHandle, state: State<'_, AppState>, id: i64) -> CmdResult<()> {
    state.write(|c| apps::delete_category(c, id))?;
    state.shared.apps_dirty.store(true, Ordering::Relaxed);
    let _ = app.emit("data-changed", ());
    Ok(())
}

// ---------- autostart ----------

#[tauri::command]
pub fn get_autostart() -> CmdResult<crate::tracker::autostart::Status> {
    crate::tracker::autostart::status().map_err(err)
}

#[tauri::command]
pub fn set_autostart(enabled: bool) -> CmdResult<crate::tracker::autostart::Status> {
    crate::tracker::autostart::set(enabled).map_err(err)?;
    crate::tracker::autostart::status().map_err(err)
}

// ---------- custom background picture ----------

const BG_EXTS: [&str; 5] = ["jpg", "jpeg", "png", "webp", "bmp"];
const MAX_BG: u64 = 50 * 1024 * 1024;

/// The stored background picture, if any: `<data dir>/background.<ext>`.
pub fn background_file(data_dir: &std::path::Path) -> Option<PathBuf> {
    BG_EXTS.iter().map(|e| data_dir.join(format!("background.{e}"))).find(|p| p.is_file())
}

fn data_dir(state: &AppState) -> PathBuf {
    state.db_path.parent().map(PathBuf::from).unwrap_or_default()
}

/// Ask for a picture and copy it into the data folder, replacing the old one.
/// Returns false when the dialog was cancelled.
#[tauri::command]
pub async fn pick_background(app: AppHandle, state: State<'_, AppState>) -> CmdResult<bool> {
    let Some(src) = picked(app.dialog().file().add_filter("Images", &BG_EXTS).blocking_pick_file())? else { return Ok(false) };
    let ext = src.extension().and_then(|e| e.to_str()).map(str::to_lowercase).unwrap_or_default();
    if !BG_EXTS.contains(&ext.as_str()) {
        return Err("unsupported image type".into());
    }
    if std::fs::metadata(&src).map_err(err)?.len() > MAX_BG {
        return Err("image is larger than 50 MB".into());
    }
    let dir = data_dir(&state);
    let tmp = dir.join("background.tmp");
    std::fs::copy(&src, &tmp).map_err(err)?;
    while let Some(old) = background_file(&dir) {
        std::fs::remove_file(old).map_err(err)?;
    }
    std::fs::rename(&tmp, dir.join(format!("background.{ext}"))).map_err(err)?;
    Ok(true)
}

#[tauri::command]
pub fn clear_background(state: State<'_, AppState>) -> CmdResult<()> {
    let dir = data_dir(&state);
    while let Some(old) = background_file(&dir) {
        std::fs::remove_file(old).map_err(err)?;
    }
    Ok(())
}

#[tauri::command]
pub fn has_background(state: State<'_, AppState>) -> bool {
    background_file(&data_dir(&state)).is_some()
}

// ---------- updates (GitHub Releases, only on request) ----------

/// Last known update check result (from the background check or the button).
pub struct UpdateSlot(pub Mutex<Option<crate::update::UpdateInfo>>);

#[tauri::command]
pub async fn check_update(app: AppHandle) -> CmdResult<crate::update::UpdateInfo> {
    use tauri::Manager;
    let info = tauri::async_runtime::spawn_blocking(crate::update::check).await.map_err(err)??;
    *app.state::<UpdateSlot>().0.lock().unwrap() = Some(info.clone());
    let _ = app.emit("update-status", &info);
    Ok(info)
}

/// What the background check found; None until it has run (or when it is off).
#[tauri::command]
pub fn get_update_status(slot: State<'_, UpdateSlot>) -> Option<crate::update::UpdateInfo> {
    slot.0.lock().unwrap().clone()
}

/// Downloads and installs the latest version, then restarts the app.
#[tauri::command]
pub async fn install_update(app: AppHandle) -> CmdResult<String> {
    let v = tauri::async_runtime::spawn_blocking(crate::update::install).await.map_err(err)??;
    // Give the UI a moment to show "restarting", then exit; a helper starts the new exe.
    let h = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(600));
        h.exit(0);
    });
    Ok(v)
}

/// Opens the project's releases page (or one release under it) in the default browser.
#[tauri::command]
pub fn open_release_page(url: Option<String>) -> CmdResult<()> {
    let url = url.filter(|u| u.starts_with(crate::update::RELEASES_PAGE)).unwrap_or_else(|| crate::update::RELEASES_PAGE.into());
    std::process::Command::new(OPENER).arg(url).spawn().map(|_| ()).map_err(err)
}
