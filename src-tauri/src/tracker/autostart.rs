//! Start at sign-in: a registry `Run` value on Windows, a LaunchAgent on macOS.
//! The app starts with `--hidden`, i.e. straight into the tray.

#[cfg(any(target_os = "macos", test))]
/// The LaunchAgent that starts the app at sign-in on macOS.
pub fn launch_agent_plist(exe: &str) -> String {
    let exe = exe.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>app.pcstats.desktop</string>
    <key>ProgramArguments</key>
    <array>
        <string>{exe}</string>
        <string>--hidden</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <!-- A restart (restore from backup) starts the new copy from this one: keep it alive. -->
    <key>AbandonProcessGroup</key>
    <true/>
</dict>
</plist>
"#
    )
}

#[cfg(target_os = "windows")]
mod imp {
    use anyhow::{bail, Result};
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
    use windows::Win32::System::Registry::{RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ};

    const KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    const NAME: &str = "PC Stats";

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(Some(0)).collect()
    }

    /// The command line Windows runs at sign-in.
    pub fn command() -> Result<String> {
        let exe = std::env::current_exe()?;
        Ok(format!("\"{}\" --hidden", exe.display()))
    }

    /// Current registry value, if any.
    pub fn registered() -> Result<Option<String>> {
        let (key, name) = (wide(KEY), wide(NAME));
        let mut buf = vec![0u16; 1024];
        let mut len = (buf.len() * 2) as u32;
        let r = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                PCWSTR(key.as_ptr()),
                PCWSTR(name.as_ptr()),
                RRF_RT_REG_SZ,
                None,
                Some(buf.as_mut_ptr().cast()),
                Some(&mut len),
            )
        };
        if r == ERROR_FILE_NOT_FOUND {
            return Ok(None);
        }
        if r != ERROR_SUCCESS {
            bail!("read autostart: {r:?}");
        }
        let n = (len as usize / 2).saturating_sub(1);
        Ok(Some(String::from_utf16_lossy(&buf[..n])))
    }

    pub fn set(enabled: bool) -> Result<()> {
        let (key, name) = (wide(KEY), wide(NAME));
        let r = if enabled {
            let value = wide(&command()?);
            unsafe {
                RegSetKeyValueW(
                    HKEY_CURRENT_USER,
                    PCWSTR(key.as_ptr()),
                    PCWSTR(name.as_ptr()),
                    REG_SZ.0,
                    Some(value.as_ptr().cast()),
                    (value.len() * 2) as u32,
                )
            }
        } else {
            match unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, PCWSTR(key.as_ptr()), PCWSTR(name.as_ptr())) } {
                ERROR_FILE_NOT_FOUND => ERROR_SUCCESS,
                r => r,
            }
        };
        if r != ERROR_SUCCESS {
            bail!("write autostart: {r:?}");
        }
        Ok(())
    }
}

#[cfg(target_os = "macos")]
mod imp {
    use anyhow::{Context, Result};
    use std::path::PathBuf;

    fn file() -> Result<PathBuf> {
        let home = std::env::var_os("HOME").context("no home folder")?;
        Ok(PathBuf::from(home).join("Library/LaunchAgents/app.pcstats.desktop.plist"))
    }

    /// The whole agent file, so that a moved app is noticed.
    pub fn command() -> Result<String> {
        Ok(super::launch_agent_plist(&std::env::current_exe()?.to_string_lossy()))
    }

    pub fn registered() -> Result<Option<String>> {
        match std::fs::read_to_string(file()?) {
            Ok(s) => Ok(Some(s)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    pub fn set(enabled: bool) -> Result<()> {
        let file = file()?;
        if enabled {
            if let Some(dir) = file.parent() {
                std::fs::create_dir_all(dir)?;
            }
            std::fs::write(&file, command()?)?;
        } else if let Err(e) = std::fs::remove_file(&file) {
            if e.kind() != std::io::ErrorKind::NotFound {
                return Err(e.into());
            }
        }
        Ok(())
    }
}

pub use imp::{command, registered, set};

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub enabled: bool,
    /// Registered for another copy of the app (e.g. a dev build or an old install path).
    pub other_path: bool,
    pub dev_build: bool,
}

pub fn status() -> anyhow::Result<Status> {
    let reg = registered()?;
    let me = command()?;
    Ok(Status {
        enabled: reg.is_some(),
        other_path: reg.as_deref().is_some_and(|r| !r.eq_ignore_ascii_case(&me)),
        dev_build: cfg!(debug_assertions),
    })
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    #[test]
    fn command_has_hidden_flag() {
        let c = super::command().unwrap();
        assert!(c.starts_with('"') && c.ends_with("\" --hidden"), "{c}");
    }
}

#[cfg(test)]
mod plist_tests {
    #[test]
    fn launch_agent_starts_hidden_and_escapes_the_path() {
        let p = super::launch_agent_plist("/Users/a/R&D <x>/PC Stats.app/Contents/MacOS/pc-stats");
        assert!(p.contains("<string>/Users/a/R&amp;D &lt;x&gt;/PC Stats.app/Contents/MacOS/pc-stats</string>"));
        assert!(p.contains("<string>--hidden</string>"));
        assert!(p.contains("<key>RunAtLoad</key>"));
        assert!(p.contains("<key>AbandonProcessGroup</key>"));
        assert!(p.contains("<string>app.pcstats.desktop</string>"));
    }
}
