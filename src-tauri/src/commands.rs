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

    /// Make sure the demo database exists and is current (regenerated daily so "today" has data).
    pub fn ensure_demo(&self, force: bool) -> Result<()> {
        let today = time::day_key(time::local_day(&Local, Utc::now().timestamp_millis()));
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
    if s.demo_mode {
        state.ensure_demo(false).map_err(err)?;
    }
    settings::save(&state.real.lock().unwrap(), &s).map_err(err)?;
    *state.shared.settings.write().unwrap() = s.clone();
    crate::tray::sync_paused(app, s.paused);
    let _ = app.emit("data-changed", ());
    Ok(s)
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

/// Manually mark / unmark an app as a game (sticks over auto-detection).
#[tauri::command]
pub fn set_game(app: AppHandle, state: State<'_, AppState>, id: i64, is_game: bool) -> CmdResult<()> {
    state.read(|c, _| crate::db::store::set_game_by_user(c, id, is_game))?;
    let _ = app.emit("data-changed", ());
    Ok(())
}
