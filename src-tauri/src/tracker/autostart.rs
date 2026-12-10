//! Start with Windows: a value under HKCU\Software\Microsoft\Windows\CurrentVersion\Run.
//! The app starts with `--hidden`, i.e. straight into the tray.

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

#[cfg(not(target_os = "windows"))]
mod imp {
    pub fn command() -> anyhow::Result<String> {
        Ok(String::new())
    }
    pub fn registered() -> anyhow::Result<Option<String>> {
        Ok(None)
    }
    pub fn set(_: bool) -> anyhow::Result<()> {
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
