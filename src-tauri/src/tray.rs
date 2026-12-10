use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Wry,
};

use crate::core::text::{self, Lang};
use crate::{commands::AppState, window};

struct PauseItem(CheckMenuItem<Wry>);
struct Items(MenuItem<Wry>, MenuItem<Wry>);

fn lang(app: &AppHandle) -> Lang {
    app.try_state::<AppState>().map(|s| Lang::parse(&s.shared.settings.read().unwrap().language)).unwrap_or(Lang::Ru)
}

pub fn create(app: &AppHandle, paused: bool, language: &str) -> tauri::Result<()> {
    let t = text::tray(Lang::parse(language));
    let open = MenuItem::with_id(app, "open", t.open, true, None::<&str>)?;
    let pause = CheckMenuItem::with_id(app, "pause", t.pause, true, paused, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", t.quit, true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&open, &PredefinedMenuItem::separator(app)?, &pause, &PredefinedMenuItem::separator(app)?, &quit],
    )?;
    app.manage(PauseItem(pause));
    app.manage(Items(open, quit));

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
        let _ = tray.set_tooltip(Some(if paused { text::tray(lang(app)).paused_tip } else { "PC Stats" }));
    }
    let _ = app.emit("settings-changed", ());
    let _ = app.emit("data-changed", ());
}

/// Re-label the tray menu after a language change.
pub fn relabel(app: &AppHandle) {
    let t = text::tray(lang(app));
    if let Some(i) = app.try_state::<Items>() {
        let _ = i.0.set_text(t.open);
        let _ = i.1.set_text(t.quit);
    }
    if let Some(p) = app.try_state::<PauseItem>() {
        let _ = p.0.set_text(t.pause);
        let paused = p.0.is_checked().unwrap_or(false);
        if let Some(tray) = app.tray_by_id("main-tray") {
            let _ = tray.set_tooltip(Some(if paused { t.paused_tip } else { "PC Stats" }));
        }
    }
}
