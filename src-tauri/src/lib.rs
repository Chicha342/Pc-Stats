//! PC Stats — Tauri application entry.
//!
//! Lifecycle: the app lives in the tray. Closing the window *destroys* the
//! webview (frees WebView2 memory) while the Rust core keeps tracking;
//! the tray / a second launch re-creates it.

mod commands;
pub mod core;
pub mod db;
pub mod settings;
mod tracker;
mod tray;
mod window;

use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};

use tauri::{Manager, RunEvent};

use commands::AppState;

pub fn run() {
    let mut tracker_handle: Option<std::thread::JoinHandle<()>> = None;

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            window::show_main(app);
        }))
        .invoke_handler(tauri::generate_handler![
            commands::get_overview,
            commands::get_settings,
            commands::update_settings,
            commands::set_paused,
        ])
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let db_path = dir.join("pcstats.sqlite");
            let conn = db::open(&db_path)?;
            let s = settings::load(&conn)?;
            let shared = Arc::new(tracker::Shared::new(s.clone()));
            app.manage(AppState { db: Mutex::new(conn), shared: shared.clone() });

            let handle = tracker::spawn(db_path, shared)?;
            app.manage(Mutex::new(Some(handle)));

            tray::create(app.handle(), s.paused)?;
            if !std::env::args().any(|a| a == "--hidden") {
                window::show_main(app.handle());
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building PC Stats");

    app.run(move |app, event| match event {
        // Closing the last window must not quit: only an explicit
        // app.exit(code) (tray → Quit) carries an exit code.
        RunEvent::ExitRequested { code: None, api, .. } => api.prevent_exit(),
        RunEvent::Exit => {
            // Stop the tracker and let it flush the open session.
            app.state::<AppState>().shared.stop.store(true, Ordering::Relaxed);
            if tracker_handle.is_none() {
                tracker_handle = app.state::<Mutex<Option<std::thread::JoinHandle<()>>>>().lock().unwrap().take();
            }
            if let Some(h) = tracker_handle.take() {
                let _ = h.join();
            }
        }
        _ => {}
    });
}
