//! Tauri commands invoked from the UI.

use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};

use chrono::{Local, Utc};
use rusqlite::Connection;
use tauri::{AppHandle, State};

use crate::db::queries::{self, Overview};
use crate::settings::{self, Settings};
use crate::tracker::Shared;

pub struct AppState {
    /// Read connection for the UI (the tracker thread has its own writer).
    pub db: Mutex<Connection>,
    pub shared: Arc<Shared>,
}

type CmdResult<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[tauri::command]
pub fn get_overview(state: State<'_, AppState>) -> CmdResult<Overview> {
    let live = *state.shared.live.lock().unwrap();
    let conn = state.db.lock().unwrap();
    queries::overview(&conn, &Local, Utc::now().timestamp_millis(), live).map_err(err)
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Settings {
    state.shared.settings.read().unwrap().clone()
}

#[tauri::command]
pub fn update_settings(app: AppHandle, state: State<'_, AppState>, settings: Settings) -> CmdResult<Settings> {
    let mut s = settings;
    s.afk_threshold_secs = s.afk_threshold_secs.clamp(30, 3600);
    settings::save(&state.db.lock().unwrap(), &s).map_err(err)?;
    *state.shared.settings.write().unwrap() = s.clone();
    crate::tray::sync_paused(&app, s.paused);
    Ok(s)
}

#[tauri::command]
pub fn set_paused(app: AppHandle, state: State<'_, AppState>, paused: bool) -> CmdResult<Settings> {
    let mut s = state.shared.settings.read().unwrap().clone();
    s.paused = paused;
    update_settings(app, state, s)
}

/// Called after any change to the apps table from the UI (used from stage 3).
#[allow(dead_code)]
pub fn mark_apps_dirty(state: &AppState) {
    state.shared.apps_dirty.store(true, Ordering::Relaxed);
}
