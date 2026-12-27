//! A program's short identity for the category and game rules.

/// For a path inside a macOS bundle: the outermost bundle's name ("visual studio code",
/// whose executable is just "Electron"). Otherwise the file name ("code.exe"). Lower-case.
pub fn app_key(path: &str) -> String {
    let p = path.to_lowercase();
    if let Some(end) = p.find(".app/") {
        let head = &p[..end];
        return head.rsplit('/').next().unwrap_or(head).to_string();
    }
    p.rsplit(['\\', '/']).next().unwrap_or(&p).to_string()
}

#[cfg(test)]
mod tests {
    use super::app_key;

    #[test]
    fn bundle_name_wins_over_executable() {
        assert_eq!(app_key("/Applications/Visual Studio Code.app/Contents/MacOS/Electron"), "visual studio code");
        // A helper inside another bundle belongs to the outer one.
        assert_eq!(app_key("/Applications/Slack.app/Contents/Frameworks/Slack Helper.app/Contents/MacOS/Slack Helper"), "slack");
        assert_eq!(app_key(r"C:\Program Files\VS Code\Code.exe"), "code.exe");
        assert_eq!(app_key("/usr/local/bin/foo"), "foo");
    }

    #[test]
    fn mac_apps_are_categorised_and_filtered() {
        use crate::core::{categories, games};
        let code = "/Applications/Visual Studio Code.app/Contents/MacOS/Electron";
        assert_eq!(categories::guess_path(code), "work");
        assert_eq!(categories::guess_path("/Applications/Telegram.app/Contents/MacOS/Telegram"), "social");
        assert_eq!(categories::guess_path("/System/Applications/Music.app/Contents/MacOS/Music"), "media");
        assert_eq!(categories::guess_path(r"C:\x\Code.exe"), "work");
        assert!(games::is_never_game("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));
        assert!(games::is_never_game(code));
        assert_eq!(games::known_game("/Applications/Hades.app/Contents/MacOS/Hades"), None);
        assert_eq!(games::known_game("/Applications/Stardew Valley.app/Contents/MacOS/StardewValley"), Some("Stardew Valley"));
    }
}
