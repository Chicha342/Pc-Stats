use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Wry,
};

use crate::{commands::AppState, window};

struct PauseItem(CheckMenuItem<Wry>);

pub fn create(app: &AppHandle, paused: bool) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Открыть PC Stats", true, None::<&str>)?;
    let pause = CheckMenuItem::with_id(app, "pause", "Пауза трекинга", true, paused, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&open, &PredefinedMenuItem::separator(app)?, &pause, &PredefinedMenuItem::separator(app)?, &quit],
    )?;
    app.manage(PauseItem(pause));

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("PC Stats")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => window::show_main(app),
            "pause" => {
                let state = app.state::<AppState>();
                let mut s = state.shared.settings.read().unwrap().clone();
                s.paused = !s.paused;
                if let Ok(conn) = state.real.lock() {
                    let _ = crate::settings::save(&conn, &s);
                }
                let paused = s.paused;
                *state.shared.settings.write().unwrap() = s;
                sync_paused(app, paused);
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                window::show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

/// Keep the tray checkbox + tooltip in sync and tell the UI.
pub fn sync_paused(app: &AppHandle, paused: bool) {
    use tauri::Emitter;
    if let Some(item) = app.try_state::<PauseItem>() {
        let _ = item.0.set_checked(paused);
    }
    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_tooltip(Some(if paused { "PC Stats — пауза" } else { "PC Stats" }));
    }
    let _ = app.emit("settings-changed", ());
    let _ = app.emit("data-changed", ());
}
