//! Update check and self-update from GitHub Releases.
//!
//! Network is used only when the user presses "Check for updates" / "Update":
//! one GET of the latest release description and, on update, the exe itself.
//! Nothing about the user is sent. HTTP goes through Windows' own client
//! (Windows.Web.Http), so the system proxy and certificates apply.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const REPO: &str = "Chicha342/Pc-Stats";
pub const RELEASES_PAGE: &str = "https://github.com/Chicha342/Pc-Stats/releases";
const MAX_EXE: u64 = 200 * 1024 * 1024;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub latest: String,
    pub available: bool,
    /// Release page of the latest version.
    pub url: String,
    pub published_at: Option<String>,
    /// Download size of the exe, bytes.
    pub size: Option<u64>,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    html_url: String,
    published_at: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<Asset>,
}

#[derive(Deserialize, Clone)]
struct Asset {
    name: String,
    size: u64,
    browser_download_url: String,
    /// "sha256:<hex>" (GitHub fills this for uploaded assets).
    digest: Option<String>,
}

/// "v1.2.3" / "1.2" -> [1, 2, 3]. Anything after a '-' (pre-release) is ignored.
fn parse_version(s: &str) -> Vec<u64> {
    s.trim().trim_start_matches(['v', 'V']).split('-').next().unwrap_or("").split('.').map(|p| p.parse().unwrap_or(0)).collect()
}

pub fn is_newer(latest: &str, current: &str) -> bool {
    let (mut a, mut b) = (parse_version(latest), parse_version(current));
    let n = a.len().max(b.len());
    a.resize(n, 0);
    b.resize(n, 0);
    a > b
}

/// The portable exe of a release (not the NSIS setup).
fn exe_asset(r: &Release) -> Option<&Asset> {
    r.assets.iter().find(|a| {
        let n = a.name.to_lowercase();
        n.ends_with(".exe") && !n.contains("setup")
    })
}

/// macOS releases are tagged "v1.2.3-mac" and published as pre-releases, so the
/// Windows updater (`/releases/latest`) never sees them.
#[cfg(any(target_os = "macos", test))]
fn mac_asset(r: &Release) -> Option<&Asset> {
    r.assets.iter().find(|a| a.name.to_lowercase().ends_with(".dmg"))
}

#[cfg(any(target_os = "macos", test))]
fn newest_mac(json: &str) -> Result<Option<Release>, String> {
    let all: Vec<Release> = serde_json::from_str(json).map_err(|e| format!("unexpected answer from GitHub: {e}"))?;
    Ok(all
        .into_iter()
        .filter(|r| !r.draft && r.tag_name.ends_with("-mac") && mac_asset(r).is_some())
        .max_by_key(|r| parse_version(&r.tag_name)))
}

#[cfg(target_os = "windows")]
fn with_com<T>(f: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
    // WinRT needs COM on this thread; commands run on pool threads.
    unsafe {
        let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
    }
    f()
}

#[cfg(target_os = "windows")]
fn client() -> Result<windows::Web::Http::HttpClient, String> {
    use windows::core::HSTRING;
    let c = windows::Web::Http::HttpClient::new().map_err(|e| e.to_string())?;
    let h = c.DefaultRequestHeaders().map_err(|e| e.to_string())?;
    let ua = format!("PC-Stats/{}", env!("CARGO_PKG_VERSION"));
    h.UserAgent().and_then(|u| u.TryParseAdd(&HSTRING::from(ua))).map_err(|e| e.to_string())?;
    h.Accept().and_then(|a| a.TryParseAdd(&HSTRING::from("application/vnd.github+json"))).map_err(|e| e.to_string())?;
    Ok(c)
}

#[cfg(target_os = "windows")]
fn uri(url: &str) -> Result<windows::Foundation::Uri, String> {
    windows::Foundation::Uri::CreateUri(&windows::core::HSTRING::from(url)).map_err(|e| e.to_string())
}

#[cfg(target_os = "windows")]
fn net_err(e: windows::core::Error) -> String {
    format!("no connection to GitHub ({})", e.message().trim())
}

#[cfg(target_os = "windows")]
fn fetch_latest() -> Result<Release, String> {
    with_com(|| {
        let url = format!("https://api.github.com/repos/{REPO}/releases/latest");
        let text = client()?.GetStringAsync(&uri(&url)?).and_then(|op| op.get()).map_err(net_err)?;
        let r: Release = serde_json::from_str(&text.to_string()).map_err(|e| format!("unexpected answer from GitHub: {e}"))?;
        if r.draft || r.prerelease {
            return Err("no published release".into());
        }
        Ok(r)
    })
}

#[cfg(target_os = "windows")]
pub fn check() -> Result<UpdateInfo, String> {
    let r = fetch_latest()?;
    let current = env!("CARGO_PKG_VERSION").to_string();
    let latest = r.tag_name.trim_start_matches(['v', 'V']).to_string();
    let asset = exe_asset(&r);
    Ok(UpdateInfo {
        available: is_newer(&latest, &current) && asset.is_some(),
        current,
        latest,
        url: r.html_url.clone(),
        published_at: r.published_at.clone(),
        size: asset.map(|a| a.size),
    })
}

#[cfg(target_os = "windows")]
fn sha256(data: &[u8]) -> Result<[u8; 32], String> {
    use windows::Win32::Security::Cryptography::{BCryptHash, BCRYPT_SHA256_ALG_HANDLE};
    let mut out = [0u8; 32];
    let st = unsafe { BCryptHash(BCRYPT_SHA256_ALG_HANDLE, None, data, &mut out) };
    if st.is_ok() {
        Ok(out)
    } else {
        Err(format!("hash failed: {:?}", st))
    }
}

#[cfg(target_os = "windows")]
fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

#[cfg(target_os = "windows")]
fn download(a: &Asset) -> Result<Vec<u8>, String> {
    if a.size > MAX_EXE {
        return Err("update file is too large".into());
    }
    let bytes = with_com(|| {
        let buf = client()?.GetBufferAsync(&uri(&a.browser_download_url)?).and_then(|op| op.get()).map_err(net_err)?;
        let len = buf.Length().map_err(|e| e.to_string())? as usize;
        let reader = windows::Storage::Streams::DataReader::FromBuffer(&buf).map_err(|e| e.to_string())?;
        let mut v = vec![0u8; len];
        reader.ReadBytes(&mut v).map_err(|e| e.to_string())?;
        Ok(v)
    })?;
    if bytes.len() as u64 != a.size {
        return Err(format!("download is incomplete ({} of {} bytes)", bytes.len(), a.size));
    }
    if let Some(want) = a.digest.as_deref().and_then(|d| d.strip_prefix("sha256:")) {
        if !hex(&sha256(&bytes)?).eq_ignore_ascii_case(want) {
            return Err("downloaded file is damaged (checksum mismatch)".into());
        }
    }
    if !bytes.starts_with(b"MZ") {
        return Err("downloaded file is not a Windows program".into());
    }
    Ok(bytes)
}

#[cfg(target_os = "windows")]
fn sibling(exe: &Path, suffix: &str) -> PathBuf {
    let mut s = exe.as_os_str().to_owned();
    s.push(suffix);
    PathBuf::from(s)
}

#[cfg(target_os = "windows")]
/// Swaps the running exe for `bytes`. A running exe can be renamed (not
/// overwritten), so the old one becomes `<exe>.old` and is removed on the next start.
fn replace_exe(exe: &Path, bytes: &[u8]) -> Result<(), String> {
    let new = sibling(exe, ".new");
    let old = sibling(exe, ".old");
    std::fs::write(&new, bytes).map_err(|e| format!("cannot write next to the program: {e}"))?;
    let _ = std::fs::remove_file(&old);
    if let Err(e) = std::fs::rename(exe, &old) {
        let _ = std::fs::remove_file(&new);
        return Err(format!("cannot replace the program: {e}"));
    }
    if let Err(e) = std::fs::rename(&new, exe) {
        let _ = std::fs::rename(&old, exe);
        return Err(format!("cannot replace the program: {e}"));
    }
    Ok(())
}

#[cfg(target_os = "windows")]
/// Starts `exe` once this process (pid) has exited, so single-instance lets it in.
fn relaunch_after_exit(exe: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let path = exe.to_string_lossy().replace('\'', "''");
    let script = format!("Wait-Process -Id {} -Timeout 60 -ErrorAction SilentlyContinue; Start-Process -FilePath '{}'", std::process::id(), path);
    std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("cannot restart: {e}"))
}

#[cfg(target_os = "windows")]
/// Downloads the latest exe, swaps it in and schedules the restart.
/// The caller exits the app afterwards.
pub fn install() -> Result<String, String> {
    let r = fetch_latest()?;
    let a = exe_asset(&r).ok_or("the release has no exe")?.clone();
    let bytes = download(&a)?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    replace_exe(&exe, &bytes)?;
    relaunch_after_exit(&exe)?;
    Ok(r.tag_name.trim_start_matches(['v', 'V']).to_string())
}

#[cfg(target_os = "windows")]
/// Removes the previous exe left by an update.
pub fn cleanup_old() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(sibling(&exe, ".old"));
    }
}

/// macOS: the newest "-mac" release. HTTP goes through the system's curl.
#[cfg(target_os = "macos")]
pub fn check() -> Result<UpdateInfo, String> {
    let ua = format!("PC-Stats/{}", env!("CARGO_PKG_VERSION"));
    let url = format!("https://api.github.com/repos/{REPO}/releases?per_page=50");
    let out = std::process::Command::new("/usr/bin/curl")
        .args(["-fsSL", "--max-time", "30", "-A", &ua, "-H", "Accept: application/vnd.github+json", &url])
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(format!("no connection to GitHub ({})", String::from_utf8_lossy(&out.stderr).trim()));
    }
    let current = env!("CARGO_PKG_VERSION").to_string();
    let Some(r) = newest_mac(&String::from_utf8_lossy(&out.stdout))? else {
        return Ok(UpdateInfo { available: false, latest: current.clone(), current, url: RELEASES_PAGE.into(), published_at: None, size: None });
    };
    let latest = r.tag_name.trim_start_matches(['v', 'V']).trim_end_matches("-mac").to_string();
    Ok(UpdateInfo {
        available: is_newer(&latest, &current),
        size: mac_asset(&r).map(|a| a.size),
        url: r.html_url.clone(),
        published_at: r.published_at.clone(),
        latest,
        current,
    })
}

/// The app is not replaced on macOS: the UI opens the release page instead.
#[cfg(target_os = "macos")]
pub fn install() -> Result<String, String> {
    Err("download the new version from the release page".into())
}

#[cfg(target_os = "macos")]
pub fn cleanup_old() {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_versions() {
        assert!(is_newer("v1.0.1", "1.0.0"));
        assert!(is_newer("1.1", "1.0.9"));
        assert!(is_newer("2.0.0", "1.99.99"));
        assert!(!is_newer("v1.0.0", "1.0.0"));
        assert!(!is_newer("1.0", "1.0.0"));
        assert!(!is_newer("0.9.9", "1.0.0"));
        assert!(!is_newer("1.0.0-beta", "1.0.0"));
    }

    #[test]
    fn picks_portable_exe() {
        let a = |n: &str| Asset { name: n.into(), size: 1, browser_download_url: String::new(), digest: None };
        let r = Release {
            tag_name: "v1".into(),
            html_url: String::new(),
            published_at: None,
            draft: false,
            prerelease: false,
            assets: vec![a("PC Stats_1.0.0_x64-setup.exe"), a("notes.md"), a("PC-Stats-1.0.0.exe")],
        };
        assert_eq!(exe_asset(&r).unwrap().name, "PC-Stats-1.0.0.exe");
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn hashes_sha256() {
        assert_eq!(hex(&sha256(b"abc").unwrap()), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
}

#[cfg(test)]
mod mac_tests {
    use super::*;

    #[test]
    fn newest_mac_release_with_a_dmg() {
        let rel = |tag: &str, draft: bool, asset: &str| {
            format!(r#"{{"tag_name":"{tag}","html_url":"u","draft":{draft},"prerelease":true,"assets":[{{"name":"{asset}","size":5,"browser_download_url":"d"}}]}}"#)
        };
        let json = format!("[{},{},{},{},{}]",
            rel("v1.6.0", false, "PC-Stats-1.6.0.exe"),
            rel("v1.9.0-mac", true, "a.dmg"),
            rel("v1.5.1-mac", false, "a.dmg"),
            rel("v1.5.10-mac", false, "b.dmg"),
            rel("v1.8.0-mac", false, "notes.md"));
        assert_eq!(newest_mac(&json).unwrap().unwrap().tag_name, "v1.5.10-mac");
        assert!(newest_mac("[]").unwrap().is_none());
        assert!(newest_mac("<html>").is_err());
    }
}
