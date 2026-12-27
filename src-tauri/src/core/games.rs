//! Game detection rules and play-session logic (pure, unit-tested).
//!
//! Detection order: never-game list → store library folders
//! (Steam / Epic / GOG) → known game executables. A fullscreen
//! heuristic and manual marking live in the tracker / UI.

/// `apps.is_game` values.
pub const GAME_NO: i64 = 0;
pub const GAME_AUTO: i64 = 1;
pub const GAME_USER_YES: i64 = 2;
pub const GAME_USER_NO: i64 = 3;

#[derive(Debug, Clone, PartialEq)]
pub struct Library {
    /// Normalized: lower-case, backslashes, trailing backslash.
    pub root: String,
    pub source: &'static str,
    /// Game title when the folder is one specific game.
    pub name: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Detected {
    pub source: &'static str,
    pub name: Option<String>,
}

pub fn normalize_dir(p: &str) -> String {
    let mut s = p.replace('/', "\\").to_lowercase();
    while s.ends_with('\\') {
        s.pop();
    }
    s.push('\\');
    s
}

use super::appid::app_key;

/// Launchers, browsers, players and system processes are never games,
/// even if they live in a game folder or run fullscreen.
pub fn is_never_game(exe_path: &str) -> bool {
    const NEVER: &[&str] = &[
        "steam.exe", "steamwebhelper.exe", "steamservice.exe", "gameoverlayui.exe", "epicgameslauncher.exe",
        "epicwebhelper.exe", "unrealcefsubprocess.exe", "crashreportclient.exe", "galaxyclient.exe",
        "galaxyclient helper.exe", "gog galaxy.exe", "battle.net.exe", "eadesktop.exe", "eabackgroundservice.exe",
        "ubisoftconnect.exe", "upc.exe", "riotclientservices.exe", "riotclientux.exe", "xboxpcapp.exe",
        "chrome.exe", "msedge.exe", "firefox.exe", "opera.exe", "brave.exe", "vivaldi.exe", "browser.exe",
        "vlc.exe", "mpc-hc64.exe", "mpc-hc.exe", "mpc-be64.exe", "potplayermini64.exe", "potplayermini.exe",
        "wmplayer.exe", "microsoft.media.player.exe", "spotify.exe", "netflix.exe", "obs64.exe", "explorer.exe",
        "applicationframehost.exe", "lockapp.exe", "searchhost.exe", "shellexperiencehost.exe",
        "startmenuexperiencehost.exe", "powerpnt.exe", "teams.exe", "ms-teams.exe", "zoom.exe", "discord.exe",
        "nvidia app.exe", "nvidia overlay.exe", "unity.exe", "unity hub.exe", "blender.exe", "code.exe",
        "devenv.exe", "pc-stats.exe", "pc stats.exe",
        // macOS: bundle names.
        "steam", "steam_osx", "steam helper", "epic games launcher", "gog galaxy", "battle.net", "google chrome", "safari",
        "firefox", "microsoft edge", "opera", "brave browser", "vivaldi", "arc", "yandex", "vlc", "iina", "quicktime player",
        "tv", "music", "spotify", "obs", "finder", "keynote", "microsoft powerpoint", "microsoft teams", "zoom.us", "discord",
        "unity", "unity hub", "blender", "visual studio code", "xcode", "pc stats",
    ];
    let n = app_key(exe_path);
    let mac_launcher = exe_path.contains(".app/") && n.ends_with("launcher");
    NEVER.contains(&n.as_str()) || mac_launcher || n.ends_with("launcher.exe") || n.contains("crashhandler") || n.contains("unins")
}

/// Popular games that don't come from a scanned library (own launchers, Xbox app, etc.).
pub fn known_game(exe_path: &str) -> Option<&'static str> {
    const KNOWN: &[(&str, &str)] = &[
        ("cs2.exe", "Counter-Strike 2"),
        ("dota2.exe", "Dota 2"),
        ("league of legends.exe", "League of Legends"),
        ("valorant-win64-shipping.exe", "VALORANT"),
        ("fortniteclient-win64-shipping.exe", "Fortnite"),
        ("r5apex.exe", "Apex Legends"),
        ("r5apex_dx12.exe", "Apex Legends"),
        ("overwatch.exe", "Overwatch 2"),
        ("wow.exe", "World of Warcraft"),
        ("hearthstone.exe", "Hearthstone"),
        ("diablo iv.exe", "Diablo IV"),
        ("genshinimpact.exe", "Genshin Impact"),
        ("starrail.exe", "Honkai: Star Rail"),
        ("zenlesszonezero.exe", "Zenless Zone Zero"),
        ("robloxplayerbeta.exe", "Roblox"),
        ("minecraft.windows.exe", "Minecraft"),
        ("osu!.exe", "osu!"),
        ("tslgame.exe", "PUBG: BATTLEGROUNDS"),
        ("gta5.exe", "Grand Theft Auto V"),
        ("gta5_enhanced.exe", "Grand Theft Auto V"),
        ("rdr2.exe", "Red Dead Redemption 2"),
        ("witcher3.exe", "The Witcher 3"),
        ("cyberpunk2077.exe", "Cyberpunk 2077"),
        ("eldenring.exe", "ELDEN RING"),
        ("bg3.exe", "Baldur's Gate 3"),
        ("bg3_dx11.exe", "Baldur's Gate 3"),
        ("rocketleague.exe", "Rocket League"),
        ("destiny2.exe", "Destiny 2"),
        ("forzahorizon5.exe", "Forza Horizon 5"),
        ("rainbowsix.exe", "Rainbow Six Siege"),
        ("rainbowsix_vulkan.exe", "Rainbow Six Siege"),
        ("cod.exe", "Call of Duty"),
        ("escapefromtarkov.exe", "Escape from Tarkov"),
        ("rustclient.exe", "Rust"),
        ("deadbydaylight-win64-shipping.exe", "Dead by Daylight"),
        ("helldivers2.exe", "HELLDIVERS 2"),
        ("terraria.exe", "Terraria"),
        ("stardew valley.exe", "Stardew Valley"),
        ("hollow_knight.exe", "Hollow Knight"),
        ("hollow knight silksong.exe", "Hollow Knight: Silksong"),
        ("celeste.exe", "Celeste"),
        ("brotato.exe", "Brotato"),
        ("factorio.exe", "Factorio"),
        ("left4dead2.exe", "Left 4 Dead 2"),
        ("hl2.exe", "Half-Life 2"),
        ("warframe.x64.exe", "Warframe"),
        ("pathofexile_x64.exe", "Path of Exile"),
        ("pathofexile2.exe", "Path of Exile 2"),
        ("marvel-win64-shipping.exe", "Marvel Rivals"),
        // macOS: bundle names.
        ("dota 2", "Dota 2"),
        ("counter-strike 2", "Counter-Strike 2"),
        ("league of legends", "League of Legends"),
        ("world of warcraft", "World of Warcraft"),
        ("hearthstone", "Hearthstone"),
        ("genshin impact", "Genshin Impact"),
        ("roblox", "Roblox"),
        ("robloxplayer", "Roblox"),
        ("osu!", "osu!"),
        ("baldur's gate 3", "Baldur's Gate 3"),
        ("cyberpunk2077", "Cyberpunk 2077"),
        ("stardew valley", "Stardew Valley"),
        ("hollow knight", "Hollow Knight"),
        ("hollow knight silksong", "Hollow Knight: Silksong"),
        ("celeste", "Celeste"),
        ("factorio", "Factorio"),
        ("terraria", "Terraria"),
    ];
    let n = app_key(exe_path);
    KNOWN.iter().find(|(e, _)| *e == n).map(|(_, name)| *name)
}

/// Longest matching library folder for an exe.
pub fn match_library<'a>(exe_path: &str, libs: &'a [Library]) -> Option<&'a Library> {
    let p = exe_path.replace('/', "\\").to_lowercase();
    libs.iter().filter(|l| p.starts_with(&l.root)).max_by_key(|l| l.root.len())
}

/// Steam ships tools and runtimes in `steamappsmmon` too.
pub fn steam_non_game(installdir: &str) -> bool {
    const NON_GAME: &[&str] = &[
        "steamworks shared", "steamvr", "wallpaper_engine", "blender", "crosshairx", "mousex",
        "steam linux runtime", "steam linux runtime - soldier", "steam linux runtime - sniper",
        "proton experimental", "proton hotfix", "obs studio", "soundpad", "lossless scaling", "aseprite",
        "rpg maker mz", "rpg maker mv", "fpsvr", "ovr advanced settings", "ovrtoolkit", "voicemeeter",
    ];
    let d = installdir.to_lowercase();
    NON_GAME.contains(&d.as_str()) || d.starts_with("proton ") || d.starts_with("steam linux runtime")
}

/// Steam writes "appid_123" until the real name is known.
pub fn clean_store_name(name: String) -> Option<String> {
    let t = name.trim();
    (!t.is_empty() && !t.to_lowercase().starts_with("appid_")).then(|| t.to_string())
}

pub const SOURCE_EXCLUDE: &str = "exclude";

pub fn classify(exe_path: &str, libs: &[Library]) -> Option<Detected> {
    if is_never_game(exe_path) {
        return None;
    }
    if let Some(l) = match_library(exe_path, libs) {
        if l.source == SOURCE_EXCLUDE {
            return None;
        }
        return Some(Detected { source: l.source, name: l.name.clone() });
    }
    known_game(exe_path).map(|n| Detected { source: "known", name: Some(n.to_string()) })
}

/// Minimal Valve KeyValues reader: returns ("key", "value") string pairs in order,
/// ignoring nesting. Enough for libraryfolders.vdf and appmanifest_*.acf.
pub fn parse_kv(text: &str) -> Vec<(String, String)> {
    let mut tokens: Vec<Option<String>> = Vec::new(); // None = brace
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' => {
                let mut s = String::new();
                while let Some(ch) = chars.next() {
                    match ch {
                        '\\' => {
                            if let Some(n) = chars.next() {
                                s.push(match n {
                                    'n' => '\n',
                                    't' => '\t',
                                    other => other,
                                });
                            }
                        }
                        '"' => break,
                        other => s.push(other),
                    }
                }
                tokens.push(Some(s));
            }
            '{' | '}' => tokens.push(None),
            '/' if chars.peek() == Some(&'/') => {
                for ch in chars.by_ref() {
                    if ch == '\n' {
                        break;
                    }
                }
            }
            _ => {}
        }
    }
    let mut out = Vec::new();
    let mut i = 0;
    while i + 1 < tokens.len() {
        if let (Some(k), Some(v)) = (&tokens[i], &tokens[i + 1]) {
            out.push((k.clone(), v.clone()));
            i += 2;
        } else {
            i += 1;
        }
    }
    out
}

pub fn steam_library_paths(vdf: &str) -> Vec<String> {
    parse_kv(vdf).into_iter().filter(|(k, _)| k.eq_ignore_ascii_case("path")).map(|(_, v)| v).collect()
}

/// (name, installdir) from an appmanifest_*.acf.
pub fn acf_game(acf: &str) -> Option<(String, String)> {
    let kv = parse_kv(acf);
    let get = |key: &str| kv.iter().find(|(k, _)| k.eq_ignore_ascii_case(key)).map(|(_, v)| v.clone());
    Some((get("name")?, get("installdir")?))
}

/// Merge sessions of one game separated by short gaps (alt-tab, loading
/// screens) into "plays". Input: (start, end) sorted by start.
/// Output: (start, end, active_ms).
pub fn merge_plays(sessions: &[(i64, i64)], max_gap_ms: i64) -> Vec<(i64, i64, i64)> {
    let mut out: Vec<(i64, i64, i64)> = Vec::new();
    for &(s, e) in sessions {
        match out.last_mut() {
            Some(last) if s - last.1 <= max_gap_ms => {
                last.1 = last.1.max(e);
                last.2 += e - s;
            }
            _ => out.push((s, e, e - s)),
        }
    }
    out
}

pub const PLAY_GAP_MS: i64 = 10 * 60_000;

#[cfg(test)]
mod tests {
    use super::*;

    const VDF: &str = r#"
"libraryfolders"
{
	"0"
	{
		"path"		"C:\\Program Files (x86)\\Steam"
		"label"		""
		"apps" { "228980" "123" }
	}
	"1"
	{
		"path"		"D:\\SteamLibrary"
	}
}"#;

    const ACF: &str = r#"
"AppState"
{
	"appid"		"730"
	"name"		"Counter-Strike 2"
	"installdir"		"Counter-Strike Global Offensive"
	"UserConfig" { "language" "russian" }
}"#;

    fn libs() -> Vec<Library> {
        vec![
            Library { root: normalize_dir(r"D:\SteamLibrary\steamapps\common"), source: "steam", name: None },
            Library {
                root: normalize_dir(r"D:\SteamLibrary\steamapps\common\Counter-Strike Global Offensive"),
                source: "steam",
                name: Some("Counter-Strike 2".into()),
            },
            Library { root: normalize_dir(r"C:\Games\Epic\Fortnite"), source: "epic", name: Some("Fortnite".into()) },
        ]
    }

    #[test]
    fn parses_steam_library_folders() {
        assert_eq!(steam_library_paths(VDF), vec![r"C:\Program Files (x86)\Steam".to_string(), r"D:\SteamLibrary".to_string()]);
    }

    #[test]
    fn parses_app_manifest() {
        assert_eq!(acf_game(ACF), Some(("Counter-Strike 2".into(), "Counter-Strike Global Offensive".into())));
    }

    #[test]
    fn library_match_prefers_specific_game_folder() {
        let d = classify(r"d:\SteamLibrary\steamapps\common\Counter-Strike Global Offensive\game\bin\win64\cs2.exe", &libs());
        assert_eq!(d, Some(Detected { source: "steam", name: Some("Counter-Strike 2".into()) }));
        let d = classify(r"D:\SteamLibrary\steamapps\common\Celeste\Celeste.exe", &libs());
        assert_eq!(d, Some(Detected { source: "steam", name: None }));
        let d = classify(r"C:\Games\Epic\Fortnite\FortniteGame\Binaries\Win64\FortniteClient-Win64-Shipping.exe", &libs());
        assert_eq!(d.unwrap().source, "epic");
    }

    #[test]
    fn launchers_and_browsers_are_never_games() {
        assert_eq!(classify(r"D:\SteamLibrary\steamapps\common\Foo\FooLauncher.exe", &libs()), None);
        assert_eq!(classify(r"C:\Program Files\Google\Chrome\Application\chrome.exe", &libs()), None);
        assert_eq!(classify(r"C:\x\unins000.exe", &libs()), None);
    }

    #[test]
    fn excluded_folders_and_appid_names() {
        let mut l = libs();
        l.push(Library { root: normalize_dir(r"D:\SteamLibrary\steamapps\common\wallpaper_engine"), source: SOURCE_EXCLUDE, name: None });
        assert_eq!(classify(r"D:\SteamLibrary\steamapps\common\wallpaper_engine\wallpaper64.exe", &l), None);
        assert!(steam_non_game("SteamVR"));
        assert!(!steam_non_game("Celeste"));
        assert_eq!(clean_store_name("appid_570".into()), None);
        assert_eq!(clean_store_name(" Dota 2 ".into()), Some("Dota 2".into()));
    }

    #[test]
    fn known_exes_without_library() {
        let d = classify(r"C:\Riot Games\VALORANT\live\ShooterGame\Binaries\Win64\VALORANT-Win64-Shipping.exe", &[]);
        assert_eq!(d, Some(Detected { source: "known", name: Some("VALORANT".into()) }));
        assert_eq!(classify(r"C:\Windows\notepad.exe", &[]), None);
    }

    #[test]
    fn plays_merge_short_gaps_only() {
        let m = 60_000;
        let s = [(0, 30 * m), (32 * m, 60 * m), (100 * m, 110 * m)];
        let p = merge_plays(&s, PLAY_GAP_MS);
        assert_eq!(p, vec![(0, 60 * m, 58 * m), (100 * m, 110 * m, 10 * m)]);
    }
}
