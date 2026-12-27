//! Reads "now playing" from Windows media sessions (GSMTC): the same data the
//! volume flyout shows. Works with Spotify, browsers, the Media Player, AIMP…
//! Only metadata is read — never audio.

#![cfg(target_os = "windows")]

use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Media::MediaPlaybackType;
use windows::Storage::Streams::{DataReader, IRandomAccessStreamReference};

use crate::core::music::{counts_as_music, is_browser_source, is_music_app, Observed, TrackKey};

pub struct Media {
    mgr: Manager,
}

pub struct Sample {
    pub obs: Observed,
    pub thumb: Option<IRandomAccessStreamReference>,
}

impl Media {
    /// Needs COM initialized on this thread.
    pub fn new() -> Option<Self> {
        let mgr = Manager::RequestAsync().ok()?.get().ok()?;
        Some(Self { mgr })
    }

    fn is_playing(s: &Session) -> bool {
        s.GetPlaybackInfo().and_then(|p| p.PlaybackStatus()).is_ok_and(|st| st == Status::Playing)
    }

    pub fn alive(&self) -> bool {
        true
    }

    /// The session to track: a playing one (the system's current first),
    /// otherwise the current one even if paused.
    pub fn sample(&self, allow_browsers: bool, music_site_playing: bool) -> Option<Sample> {
        let current = self.mgr.GetCurrentSession().ok();
        let sessions = self.mgr.GetSessions().ok()?;
        // Only music players, plus browsers when allowed (checked again per track below).
        let allowed = |s: &Session| {
            s.SourceAppUserModelId().is_ok_and(|id| {
                let id = id.to_string();
                is_music_app(&id) || (allow_browsers && is_browser_source(&id))
            })
        };
        let chosen = current
            .clone()
            .filter(|s| allowed(s) && Self::is_playing(s))
            .or_else(|| sessions.into_iter().find(|s| allowed(s) && Self::is_playing(s)))
            .or_else(|| current.filter(allowed))?;

        let source = chosen.SourceAppUserModelId().ok()?.to_string();
        let props = chosen.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
        if props.PlaybackType().and_then(|t| t.Value()).is_ok_and(|t| t == MediaPlaybackType::Video) {
            return None;
        }
        let title = props.Title().ok()?.to_string().trim().to_string();
        if title.is_empty() {
            return None;
        }
        let artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
        let album = props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default();
        if !counts_as_music(&source, &artist, &album, music_site_playing) {
            return None;
        }
        let duration_ms = chosen
            .GetTimelineProperties()
            .and_then(|t| t.EndTime())
            .ok()
            .map(|d| d.Duration / 10_000)
            .filter(|ms| *ms > 0);
        Some(Sample {
            obs: Observed {
                key: TrackKey { title, artist: artist.trim().to_string(), album: album.trim().to_string() },
                source,
                playing: Self::is_playing(&chosen),
                duration_ms,
            },
            thumb: props.Thumbnail().ok(),
        })
    }
}

/// Album art bytes (usually a JPEG/PNG of a few dozen KB).
pub fn read_thumb(r: &IRandomAccessStreamReference) -> Option<(Vec<u8>, String)> {
    let stream = r.OpenReadAsync().ok()?.get().ok()?;
    let size = stream.Size().ok()?;
    if size == 0 || size > 1_500_000 {
        return None;
    }
    let mime = stream
        .ContentType()
        .ok()
        .map(|h| h.to_string())
        .filter(|m| m.starts_with("image/"))
        .unwrap_or_else(|| "image/jpeg".into());
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0).ok()?).ok()?;
    let n = reader.LoadAsync(size as u32).ok()?.get().ok()?;
    let mut buf = vec![0u8; n as usize];
    reader.ReadBytes(&mut buf).ok()?;
    Some((buf, mime))
}

#[cfg(test)]
mod tests {
    /// Prints what Windows reports as playing. Run:
    /// cargo test media_probe -- --ignored --nocapture
    #[test]
    #[ignore]
    fn media_probe() {
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
        }
        let m = super::Media::new().expect("GSMTC manager");
        match m.sample(true, true) {
            Some(s) => {
                let cover = s.thumb.as_ref().and_then(super::read_thumb).map(|(b, m)| format!("{} bytes {m}", b.len()));
                eprintln!("PLAYING={} {:?} src={} dur={:?} cover={cover:?}", s.obs.playing, s.obs.key, s.obs.source, s.obs.duration_ms);
            }
            None => eprintln!("nothing playing"),
        }
    }
}
