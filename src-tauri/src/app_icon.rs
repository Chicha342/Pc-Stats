//! Icon of the window, the taskbar and the tray: it follows the chosen design and its colour.
//! The icon of the .exe file itself cannot change while the app is installed, it is the blue one of the current design.

use tauri::{image::Image, AppHandle, Manager};

use crate::{commands::AppState, settings, window};

macro_rules! icon {
    ($name:literal) => {
        Icon { small: include_bytes!(concat!("../icons/design/", $name, "-32.png")), big: include_bytes!(concat!("../icons/design/", $name, "-64.png")) }
    };
}

#[derive(Debug, PartialEq)]
struct Icon {
    small: &'static [u8],
    big: &'static [u8],
}

/// `prefs` is the JSON of src/lib/prefs.ts. Anything unreadable means the default, legacy.
fn choose(prefs: Option<&str>) -> Icon {
    let v: serde_json::Value = prefs.and_then(|p| serde_json::from_str(p).ok()).unwrap_or_default();
    if v["pcstats-design"] != "current" {
        return icon!("legacy");
    }
    let ui: serde_json::Value = v["pcstats-ui"].as_str().and_then(|s| serde_json::from_str(s).ok()).unwrap_or_default();
    match ui["state"]["accent"].as_str() {
        Some("ocean") => icon!("ocean"),
        Some("amethyst") => icon!("amethyst"),
        Some("garnet") => icon!("garnet"),
        Some("gold") => icon!("gold"),
        _ => icon!("green"),
    }
}

/// Show the icon of the stored look.
pub fn refresh(app: &AppHandle) {
    let prefs = app.try_state::<AppState>().and_then(|s| settings::load_ui(&s.real.lock().unwrap()).ok().flatten());
    apply(app, prefs.as_deref());
}

pub fn apply(app: &AppHandle, prefs: Option<&str>) {
    let icon = choose(prefs);
    if let Some(tray) = app.tray_by_id("main-tray") {
        match Image::from_bytes(icon.small) {
            Ok(i) => {
                let _ = tray.set_icon(Some(i));
            }
            Err(e) => log::warn!("tray icon: {e}"),
        }
    }
    if let Some(w) = app.get_webview_window(window::MAIN) {
        match Image::from_bytes(icon.small) {
            Ok(i) => {
                let _ = w.set_icon(i);
            }
            Err(e) => log::warn!("window icon: {e}"),
        }
        #[cfg(target_os = "windows")]
        set_taskbar_icon(&w, icon.big);
    }
}

/// `set_icon` gives a window only its small icon, the taskbar and Alt+Tab show the big one.
#[cfg(target_os = "windows")]
fn set_taskbar_icon(w: &tauri::WebviewWindow, png: &'static [u8]) {
    use std::sync::Mutex;
    use windows::Win32::{
        Foundation::{HWND, LPARAM, WPARAM},
        UI::WindowsAndMessaging::{CreateIconFromResourceEx, DestroyIcon, SendMessageW, HICON, ICON_BIG, LR_DEFAULTCOLOR, WM_SETICON},
    };
    /// The icon in use, destroyed once the window has the next one.
    static CURRENT: Mutex<isize> = Mutex::new(0);

    let Ok(hwnd) = w.hwnd() else { return };
    let hwnd = HWND(hwnd.0 as _);
    // SAFETY: the bytes are a whole PNG, the handle belongs to a living window of this process.
    unsafe {
        let Ok(icon) = CreateIconFromResourceEx(png, true, 0x0003_0000, 64, 64, LR_DEFAULTCOLOR) else {
            log::warn!("taskbar icon not created");
            return;
        };
        SendMessageW(hwnd, WM_SETICON, Some(WPARAM(ICON_BIG as usize)), Some(LPARAM(icon.0 as isize)));
        let old = std::mem::replace(&mut *CURRENT.lock().unwrap(), icon.0 as isize);
        if old != 0 {
            let _ = DestroyIcon(HICON(old as _));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn prefs(design: &str, accent: &str) -> String {
        let ui = serde_json::json!({ "state": { "accent": accent } }).to_string();
        serde_json::json!({ "pcstats-ui": ui, "pcstats-design": design }).to_string()
    }

    #[test]
    fn follows_design_and_accent() {
        assert_eq!(choose(Some(&prefs("current", "ocean"))), icon!("ocean"));
        assert_eq!(choose(Some(&prefs("current", "unknown"))), icon!("green"));
        assert_eq!(choose(Some(&prefs("legacy", "ocean"))), icon!("legacy"));
    }

    #[test]
    fn unreadable_prefs_mean_legacy() {
        assert_eq!(choose(None), icon!("legacy"));
        assert_eq!(choose(Some("{")), icon!("legacy"));
        assert_eq!(choose(Some(r#"{"pcstats-design":null}"#)), icon!("legacy"));
    }

    #[test]
    fn every_icon_is_a_picture() {
        for i in [icon!("legacy"), icon!("green"), icon!("ocean"), icon!("amethyst"), icon!("garnet"), icon!("gold")] {
            assert_eq!(Image::from_bytes(i.small).unwrap().width(), 32);
            assert_eq!(Image::from_bytes(i.big).unwrap().width(), 64);
        }
    }
}
