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

fn with_com<T>(f: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
    // WinRT needs COM on this thread; commands run on pool threads.
    unsafe {
        let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
    }
    f()
}

fn client() -> Result<windows::Web::Http::HttpClient, String> {
    use windows::core::HSTRING;
    let c = windows::Web::Http::HttpClient::new().map_err(|e| e.to_string())?;
    let h = c.DefaultRequestHeaders().map_err(|e| e.to_string())?;
    let ua = format!("PC-Stats/{}", env!("CARGO_PKG_VERSION"));
    h.UserAgent().and_then(|u| u.TryParseAdd(&HSTRING::from(ua))).map_err(|e| e.to_string())?;
    h.Accept().and_then(|a| a.TryParseAdd(&HSTRING::from("application/vnd.github+json"))).map_err(|e| e.to_string())?;
    Ok(c)
}

fn uri(url: &str) -> Result<windows::Foundation::Uri, String> {
    windows::Foundation::Uri::CreateUri(&windows::core::HSTRING::from(url)).map_err(|e| e.to_string())
}

fn net_err(e: windows::core::Error) -> String {
    format!("no connection to GitHub ({})", e.message().trim())
}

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

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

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

fn sibling(exe: &Path, suffix: &str) -> PathBuf {
    let mut s = exe.as_os_str().to_owned();
    s.push(suffix);
    PathBuf::from(s)
}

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

/// Removes the previous exe left by an update.
pub fn cleanup_old() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(sibling(&exe, ".old"));
    }
}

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

    #[test]
    fn hashes_sha256() {
        assert_eq!(hex(&sha256(b"abc").unwrap()), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }
}
