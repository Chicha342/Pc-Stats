//! Default category guesses for well-known executables. Users can override.

/// Returns a category key for an exe file name (lower-case, e.g. "code.exe").
pub fn guess(exe_name: &str) -> &'static str {
    let n = exe_name.to_ascii_lowercase();
    let n = n.as_str();
    const WORK: &[&str] = &[
        "code.exe", "cursor.exe", "devenv.exe", "idea64.exe", "pycharm64.exe", "rider64.exe", "webstorm64.exe",
        "clion64.exe", "goland64.exe", "datagrip64.exe", "studio64.exe", "sublime_text.exe", "notepad++.exe",
        "windowsterminal.exe", "powershell.exe", "pwsh.exe", "cmd.exe", "wt.exe", "winword.exe", "excel.exe",
        "powerpnt.exe", "outlook.exe", "olk.exe", "ms-teams.exe", "teams.exe", "slack.exe", "zoom.exe", "figma.exe",
        "notion.exe", "postman.exe", "docker desktop.exe", "unity.exe", "blender.exe", "photoshop.exe",
        "illustrator.exe", "afterfx.exe", "premiere.exe", "resolve.exe", "claude.exe", "githubdesktop.exe",
        "explorer.exe",
    ];
    const STUDY: &[&str] = &["obsidian.exe", "anki.exe", "acrord32.exe", "acrobat.exe", "sumatrapdf.exe", "zotero.exe", "onenote.exe"];
    const SOCIAL: &[&str] = &["telegram.exe", "discord.exe", "whatsapp.exe", "viber.exe", "signal.exe", "skype.exe", "messenger.exe"];
    const MEDIA: &[&str] = &[
        "spotify.exe", "vlc.exe", "mpc-hc64.exe", "mpc-be64.exe", "potplayermini64.exe", "aimp.exe", "foobar2000.exe",
        "itunes.exe", "applemusic.exe", "yandexmusic.exe", "netflix.exe", "obs64.exe", "musicbee.exe",
    ];
    const GAMES: &[&str] = &[
        "steam.exe", "steamwebhelper.exe", "epicgameslauncher.exe", "galaxyclient.exe", "battle.net.exe",
        "riotclientservices.exe", "eadesktop.exe", "ubisoftconnect.exe", "minecraft.exe", "javaw.exe",
    ];
    if WORK.contains(&n) {
        "work"
    } else if STUDY.contains(&n) {
        "study"
    } else if SOCIAL.contains(&n) {
        "social"
    } else if MEDIA.contains(&n) {
        "media"
    } else if GAMES.contains(&n) {
        "games"
    } else {
        "other"
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn guesses_are_case_insensitive() {
        assert_eq!(super::guess("Code.exe"), "work");
        assert_eq!(super::guess("TELEGRAM.EXE"), "social");
        assert_eq!(super::guess("unknown.exe"), "other");
    }
}
