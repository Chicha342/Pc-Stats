use tauri::{AppHandle, Manager, WebviewWindow, WebviewWindowBuilder};

pub const MAIN: &str = "main";

/// Focus the main window, creating it from config if it was closed.
pub fn show_main(app: &AppHandle) {
    // macOS: an icon in the Dock while the window is open, only the menu bar otherwise.
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return;
    }
    let Some(cfg) = app.config().app.windows.iter().find(|w| w.label == MAIN).cloned() else {
        log::error!("main window config missing");
        return;
    };
    match WebviewWindowBuilder::from_config(app, &cfg).and_then(|b| b.build()) {
        Ok(w) => {
            apply_backdrop(&w);
            crate::app_icon::refresh(app);
            let _ = w.set_focus();
        }
        Err(e) => log::error!("failed to create main window: {e}"),
    }
}

/// Mica on Windows 11, Acrylic fallback on Windows 10, vibrancy on macOS.
/// Mica follows the window theme, which the UI sets via `setTheme`.
fn apply_backdrop(w: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        use window_vibrancy::{apply_acrylic, apply_mica};
        if apply_mica(w, None).is_err() {
            let _ = apply_acrylic(w, Some((18, 18, 24, 110)));
        }
    }
    #[cfg(target_os = "macos")]
    {
        use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};
        if let Err(e) = apply_vibrancy(w, NSVisualEffectMaterial::UnderWindowBackground, None, None) {
            log::warn!("vibrancy: {e}");
        }
    }
}
