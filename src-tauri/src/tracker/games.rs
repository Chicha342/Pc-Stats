//! Scans installed game libraries (Steam, Epic, GOG) into folder rules.

#![cfg(target_os = "windows")]

use std::path::{Path, PathBuf};

use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::ERROR_SUCCESS;
use windows::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ,
    RRF_RT_REG_SZ,
};

use crate::core::games::{acf_game, clean_store_name, normalize_dir, steam_library_paths, steam_non_game, Library, SOURCE_EXCLUDE};

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn reg_string(root: HKEY, subkey: &str, value: &str) -> Option<String> {
    let (k, v) = (wide(subkey), wide(value));
    let mut buf = vec![0u16; 1024];
    let mut size = (buf.len() * 2) as u32;
    let r = unsafe {
        RegGetValueW(
            root,
            PCWSTR(k.as_ptr()),
            PCWSTR(v.as_ptr()),
            RRF_RT_REG_SZ,
            None,
            Some(buf.as_mut_ptr() as *mut _),
            Some(&mut size),
        )
    };
    if r != ERROR_SUCCESS {
        return None;
    }
    let len = (size as usize / 2).saturating_sub(1);
    let s = String::from_utf16_lossy(&buf[..len.min(buf.len())]);
    let s = s.trim_end_matches('\0').to_string();
    (!s.is_empty()).then_some(s)
}

fn reg_subkeys(root: HKEY, subkey: &str) -> Vec<String> {
    let mut out = Vec::new();
    let k = wide(subkey);
    let mut h = HKEY::default();
    unsafe {
        if RegOpenKeyExW(root, PCWSTR(k.as_ptr()), None, KEY_READ, &mut h) != ERROR_SUCCESS {
            return out;
        }
        for i in 0.. {
            let mut name = vec![0u16; 256];
            let mut len = name.len() as u32;
            let r = RegEnumKeyExW(h, i, Some(PWSTR(name.as_mut_ptr())), &mut len, None, None, None, None);
            if r != ERROR_SUCCESS {
                break;
            }
            out.push(String::from_utf16_lossy(&name[..len as usize]));
        }
        let _ = RegCloseKey(h);
    }
    out
}

fn steam(libs: &mut Vec<Library>) {
    let root = reg_string(HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath")
        .or_else(|| reg_string(HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"));
    let Some(root) = root else { return };
    let root = PathBuf::from(root.replace('/', "\\"));
    let mut paths = vec![root.clone()];
    if let Ok(vdf) = std::fs::read_to_string(root.join(r"steamapps\libraryfolders.vdf")) {
        paths.extend(steam_library_paths(&vdf).into_iter().map(PathBuf::from));
    }
    paths.sort();
    paths.dedup();
    for lib in paths {
        let apps = lib.join("steamapps");
        let common = apps.join("common");
        if !common.exists() {
            continue;
        }
        libs.push(Library { root: normalize_dir(&common.to_string_lossy()), source: "steam", name: None });
        let Ok(rd) = std::fs::read_dir(&apps) else { continue };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_lowercase();
            if !(name.starts_with("appmanifest_") && name.ends_with(".acf")) {
                continue;
            }
            if let Some((title, dir)) = std::fs::read_to_string(e.path()).ok().as_deref().and_then(acf_game) {
                let excluded = steam_non_game(&dir);
                libs.push(Library {
                    root: normalize_dir(&common.join(&dir).to_string_lossy()),
                    source: if excluded { SOURCE_EXCLUDE } else { "steam" },
                    name: if excluded { None } else { clean_store_name(title) },
                });
            }
        }
    }
}

fn epic(libs: &mut Vec<Library>) {
    let dir = Path::new(r"C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests");
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        if e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("item")) {
            let Ok(text) = std::fs::read_to_string(e.path()) else { continue };
            let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
            // Skip engine installs, plugins and other non-game entries.
            let is_app = v["AppCategories"].as_array().is_none_or(|c| c.iter().any(|x| x.as_str() == Some("games")));
            if let (Some(loc), true) = (v["InstallLocation"].as_str(), is_app) {
                libs.push(Library {
                    root: normalize_dir(loc),
                    source: "epic",
                    name: v["DisplayName"].as_str().map(String::from),
                });
            }
        }
    }
}

fn gog(libs: &mut Vec<Library>) {
    const KEY: &str = r"SOFTWARE\WOW6432Node\GOG.com\Games";
    for id in reg_subkeys(HKEY_LOCAL_MACHINE, KEY) {
        let sub = format!(r"{KEY}\{id}");
        if let Some(path) = reg_string(HKEY_LOCAL_MACHINE, &sub, "path") {
            libs.push(Library {
                root: normalize_dir(&path),
                source: "gog",
                name: reg_string(HKEY_LOCAL_MACHINE, &sub, "gameName"),
            });
        }
    }
}

/// All known game folders on this PC. Takes a few milliseconds.
pub fn scan_libraries() -> Vec<Library> {
    let mut libs = Vec::new();
    steam(&mut libs);
    epic(&mut libs);
    gog(&mut libs);
    libs.sort_by(|a, b| a.root.cmp(&b.root));
    libs.dedup_by(|a, b| a.root == b.root);
    libs
}

#[cfg(test)]
mod tests {
    /// Prints what this PC's scan finds. Run: cargo test scan_this_pc -- --ignored --nocapture
    #[test]
    #[ignore]
    fn scan_this_pc() {
        let libs = super::scan_libraries();
        for l in &libs {
            eprintln!("{:6} {:40} {}", l.source, l.name.clone().unwrap_or_default(), l.root);
        }
        eprintln!("total: {}", libs.len());
    }
}
