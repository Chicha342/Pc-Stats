//! PC Stats — Tauri application entry.
//!
//! Lifecycle: the app lives in the tray. Closing the window *destroys* the
//! webview (frees WebView2 memory) while the Rust core keeps tracking;
//! the tray / a second launch re-creates it.

mod app_icon;
mod bridge;
mod commands;
pub mod core;
pub mod db;
pub mod settings;
mod tracker;
mod tray;
mod update;
mod window;

use std::borrow::Cow;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};

use tauri::http::Response;
use tauri::{Manager, RunEvent};

use commands::AppState;

struct MusicThread(Mutex<Option<std::thread::JoinHandle<()>>>);
struct AlertsThread(Mutex<Option<std::thread::JoinHandle<()>>>);

/// Release builds start with Windows by default (once; the user can turn it off),
/// and follow the app if it was reinstalled to another folder.
fn setup_autostart(conn: &rusqlite::Connection, s: &mut settings::Settings) {
    use tracker::autostart;
    if cfg!(debug_assertions) {
        return;
    }
    let result = if !s.autostart_initialized {
        s.autostart_initialized = true;
        let _ = settings::save(conn, s);
        autostart::set(true)
    } else {
        match autostart::status() {
            Ok(st) if st.enabled && st.other_path => autostart::set(true),
            Ok(_) => Ok(()),
            Err(e) => Err(e),
        }
    };
    if let Err(e) = result {
        log::error!("autostart: {e:#}");
    }
}

pub fn run() {
    let mut tracker_handle: Option<std::thread::JoinHandle<()>> = None;

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            window::show_main(app);
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        // Album art: http://cover.localhost/<track id>.
        .register_uri_scheme_protocol("cover", |ctx, req| {
            let id: Option<i64> = req.uri().path().trim_start_matches('/').parse().ok();
            let state = ctx.app_handle().state::<AppState>();
            match id.and_then(|id| state.read(|c, _| db::music::cover(c, id)).ok().flatten()) {
                Some((bytes, mime)) => Response::builder()
                    .header("Content-Type", mime)
                    .header("Cache-Control", "max-age=86400")
                    .header("Access-Control-Allow-Origin", "*")
                    .body(Cow::Owned(bytes))
                    .unwrap(),
                None => Response::builder().status(404).header("Cache-Control", "no-store").body(Cow::Borrowed(&[][..])).unwrap(),
            }
        })
        // Custom background picture: http://bg.localhost/<any cache-buster>.
        .register_uri_scheme_protocol("bg", |ctx, _req| {
            let state = ctx.app_handle().state::<AppState>();
            let file = state.db_path.parent().and_then(commands::background_file);
            let found = file.and_then(|p| {
                let mime = match p.extension().and_then(|e| e.to_str()) {
                    Some("png") => "image/png",
                    Some("webp") => "image/webp",
                    Some("bmp") => "image/bmp",
                    _ => "image/jpeg",
                };
                std::fs::read(&p).ok().map(|b| (b, mime))
            });
            match found {
                Some((bytes, mime)) => Response::builder()
                    .header("Content-Type", mime)
                    .header("Cache-Control", "no-cache")
                    .header("Access-Control-Allow-Origin", "*")
                    .body(Cow::Owned(bytes))
                    .unwrap(),
                None => Response::builder().status(404).header("Cache-Control", "no-store").body(Cow::Borrowed(&[][..])).unwrap(),
            }
        })
        // App icons: http://appicon.localhost/<app id> (PNG from the database).
        .register_uri_scheme_protocol("appicon", |ctx, req| {
            let id: Option<i64> = req.uri().path().trim_start_matches('/').parse().ok();
            let state = ctx.app_handle().state::<AppState>();
            let png = id.and_then(|id| state.read(|c, _| db::apps::icon(c, id)).ok().flatten());
            match png {
                Some(bytes) => Response::builder()
                    .header("Content-Type", "image/png")
                    .header("Cache-Control", "max-age=86400")
                    .header("Access-Control-Allow-Origin", "*")
                    .body(Cow::Owned(bytes))
                    .unwrap(),
                None => Response::builder()
                    .status(404)
                    .header("Cache-Control", "no-store")
                    .body(Cow::Borrowed(&[][..]))
                    .unwrap(),
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_overview,
            commands::get_apps,
            commands::get_app_detail,
            commands::get_categories,
            commands::update_app,
            commands::get_settings,
            commands::get_ui_prefs,
            commands::set_ui_prefs,
            commands::update_settings,
            commands::regenerate_demo,
            commands::get_games,
            commands::set_game,
            commands::set_app_background,
            commands::get_sites,
            commands::set_site_ignored,
            commands::get_extension_status,
            commands::regenerate_extension_token,
            commands::open_extension_folder,
            commands::pick_background,
            commands::check_update,
            commands::get_update_status,
            commands::install_update,
            commands::open_release_page,
            commands::clear_background,
            commands::has_background,
            commands::get_music,
            commands::get_music_artist,
            commands::set_game_completed,
            commands::get_report,
            commands::get_calendar,
            commands::get_years,
            commands::get_timeline,
            commands::save_png,
            commands::get_goals,
            commands::create_goal,
            commands::update_goal,
            commands::delete_goal,
            commands::get_goal_targets,
            commands::get_productivity,
            commands::set_language,
            commands::test_notification,
            commands::export_json,
            commands::export_csv,
            commands::import_json,
            commands::delete_data,
            commands::list_backups,
            commands::backup_now,
            commands::open_backups_folder,
            commands::restore_backup,
            commands::update_category,
            commands::create_category,
            commands::delete_category,
            commands::get_autostart,
            commands::set_autostart,
        ])
        .setup(|app| {
            update::cleanup_old();
            let dir = app.path().app_data_dir()?;
            let db_path = dir.join("pcstats.sqlite");
            // Keep an already unpacked extension current after an update (the browser
            // picks it up on its next reload of the extension).
            if dir.join("extension").is_dir() {
                if let Err(e) = commands::write_extension(&dir.join("extension")) {
                    log::warn!("extension refresh: {e}");
                }
            }
            let backup_dir = dir.join("backups");
            match db::data::apply_pending_restore(&db_path) {
                Ok(true) => log::info!("restored database from backup"),
                Ok(false) => {}
                Err(e) => log::error!("restore failed: {e:#}"),
            }
            let conn = db::open(&db_path)?;
            let mut s = settings::load(&conn)?;
            if s.extension_token.is_empty() {
                s.extension_token = bridge::new_token();
                settings::save(&conn, &s)?;
            }
            setup_autostart(&conn, &mut s);
            let shared = Arc::new(tracker::Shared::new(s.clone()));
            let state = AppState {
                real: Mutex::new(conn),
                demo: Mutex::new(None),
                demo_path: dir.join("demo.sqlite"),
                shared: shared.clone(),
                db_path: db_path.clone(),
                backup_dir: backup_dir.clone(),
            };
            if s.demo_mode {
                if let Err(e) = state.ensure_demo(false) {
                    log::error!("demo data: {e:#}");
                }
            }
            app.manage(state);
            app.manage(commands::UpdateSlot(Mutex::new(None)));
            spawn_update_checks(app.handle().clone(), shared.clone());

            let handle = tracker::spawn(db_path.clone(), shared.clone())?;
            let app_handle = app.handle().clone();
            // A busy port is not fatal: the app works, Settings shows the error.
            let h2 = app_handle.clone();
            let _ = bridge::spawn(db_path.clone(), shared.clone(), move || {
                use tauri::Emitter;
                let _ = app_handle.emit("data-changed", ());
            });
            let h3 = app.handle().clone();
            let alerts = tracker::alerts::spawn(db_path.clone(), backup_dir, shared.clone(), move |a| {
                let lang = core::text::Lang::parse(&h3.state::<AppState>().shared.settings.read().unwrap().language);
                let (title, body) = core::text::alert(lang, a);
                commands::notify(&h3, &title, &body);
                use tauri::Emitter;
                let _ = h3.emit("data-changed", ());
            })?;
            app.manage(AlertsThread(Mutex::new(Some(alerts))));
            let music = tracker::music::spawn(db_path, shared, move || {
                use tauri::Emitter;
                let _ = h2.emit("data-changed", ());
            })?;
            app.manage(MusicThread(Mutex::new(Some(music))));
            app.manage(Mutex::new(Some(handle)));

            tray::create(app.handle(), s.paused, &s.language)?;
            app_icon::refresh(app.handle());
            if !std::env::args().any(|a| a == "--hidden") {
                window::show_main(app.handle());
            } else {
                #[cfg(target_os = "macos")]
                app.handle().set_activation_policy(tauri::ActivationPolicy::Accessory)?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building PC Stats");

    app.run(move |app, event| match event {
        // Closing the last window must not quit: only an explicit
        // app.exit(code) (tray → Quit) carries an exit code.
        RunEvent::ExitRequested { code: None, api, .. } => api.prevent_exit(),
        // macOS: the app was opened again (Finder, Dock) while it sits in the menu bar.
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => window::show_main(app),
        #[cfg(target_os = "macos")]
        RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } if label == window::MAIN => {
            let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
        }
        RunEvent::Exit => {
            // Stop the tracker and let it flush the open session.
            app.state::<AppState>().shared.stop.store(true, Ordering::Relaxed);
            if tracker_handle.is_none() {
                tracker_handle = app.state::<Mutex<Option<std::thread::JoinHandle<()>>>>().lock().unwrap().take();
            }
            if let Some(h) = tracker_handle.take() {
                let _ = h.join();
            }
            // Let the music thread flush the play in progress.
            if let Some(h) = app.state::<MusicThread>().0.lock().unwrap().take() {
                let _ = h.join();
            }
            if let Some(h) = app.state::<AlertsThread>().0.lock().unwrap().take() {
                let _ = h.join();
            }
        }
        _ => {}
    });
}

/// Background update check: 20 s after start, then once a day, while the
/// "check for updates" setting is on. Failures (offline) are silent.
fn spawn_update_checks(app: tauri::AppHandle, shared: Arc<tracker::Shared>) {
    use std::time::Duration;
    use tauri::Emitter;
    let _ = std::thread::Builder::new().name("update-check".into()).spawn(move || {
        let mut wait = Duration::from_secs(20);
        loop {
            std::thread::sleep(wait);
            wait = Duration::from_secs(24 * 3600);
            if shared.stop.load(Ordering::Relaxed) {
                return;
            }
            if !shared.settings.read().unwrap().check_updates {
                continue;
            }
            match update::check() {
                Ok(info) => {
                    *app.state::<commands::UpdateSlot>().0.lock().unwrap() = Some(info.clone());
                    let _ = app.emit("update-status", &info);
                }
                Err(e) => log::info!("update check: {e}"),
            }
        }
    });
}
