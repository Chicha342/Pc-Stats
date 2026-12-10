//! Music thread: polls the media session every 2 s, counts plays (≥ 30 s)
//! and stores them. Runs apart from the app tracker so slow WinRT calls
//! never delay window sampling.

use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;

use anyhow::Result;
use chrono::{Local, Utc};
use rusqlite::Connection;

use super::Shared;
use crate::core::music::{Listener, MusicEvent};
use crate::db::{self, music};

const POLL: Duration = Duration::from_secs(2);

struct State {
    conn: Connection,
    listener: Listener,
    writer: music::Writer,
}

impl State {
    fn apply(&mut self, events: Vec<MusicEvent>) -> Result<bool> {
        let mut counted = false;
        for ev in &events {
            self.writer.apply(&mut self.conn, &Local, ev)?;
            counted |= matches!(ev, MusicEvent::Count { .. });
        }
        Ok(counted)
    }
}

pub fn spawn(db_path: PathBuf, shared: Arc<Shared>, on_data: impl Fn() + Send + 'static) -> Result<JoinHandle<()>> {
    let conn = db::open(&db_path)?;
    Ok(std::thread::Builder::new().name("music".into()).spawn(move || {
        #[cfg(target_os = "windows")]
        unsafe {
            use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let mut st = State { conn, listener: Listener::new(), writer: music::Writer::default() };
        #[cfg(target_os = "windows")]
        let mut media: Option<super::media::Media> = None;
        let mut retry_at = 0i64;

        while !shared.stop.load(Ordering::Relaxed) {
            let now = Utc::now().timestamp_millis();
            let settings = shared.settings.read().unwrap().clone();
            let enabled = settings.track_music && !settings.paused;

            #[cfg(target_os = "windows")]
            let sample = if enabled {
                if media.is_none() && now >= retry_at {
                    media = super::media::Media::new();
                    if media.is_none() {
                        log::warn!("media sessions unavailable; retrying in a minute");
                        retry_at = now + 60_000;
                    }
                }
                // The extension reports audible tabs every ~30 s and on every change.
                let site = now - shared.music_site_at.load(Ordering::Relaxed) < 75_000;
                media.as_ref().and_then(|m| m.sample(settings.music_browsers, site))
            } else {
                None
            };
            #[cfg(not(target_os = "windows"))]
            let sample: Option<()> = None;

            #[cfg(target_os = "windows")]
            let (obs, thumb) = match sample {
                Some(s) => (Some(s.obs), s.thumb),
                None => (None, None),
            };
            #[cfg(not(target_os = "windows"))]
            let (obs, thumb): (Option<crate::core::music::Observed>, Option<()>) = (sample.map(|_| unreachable!()), None);

            let events = if enabled { st.listener.feed(now, obs) } else { st.listener.stop(now) };
            match st.apply(events) {
                Ok(true) => {
                    // A new play: grab the album art once per track.
                    #[cfg(target_os = "windows")]
                    if let (Some((_, track)), Some(t)) = (st.writer.play, thumb.as_ref()) {
                        let missing: bool = st
                            .conn
                            .query_row("SELECT cover IS NULL FROM tracks WHERE id = ?1", [track], |r| r.get(0))
                            .unwrap_or(false);
                        if missing {
                            if let Some((bytes, mime)) = super::media::read_thumb(t) {
                                let key = st.listener.now_playing().map(|n| n.0.clone());
                                if let Some(k) = key {
                                    let _ = music::set_cover(&st.conn, &k, Some((&bytes, &mime)));
                                }
                            }
                        }
                    }
                    #[cfg(not(target_os = "windows"))]
                    let _ = &thumb;
                    on_data();
                }
                Ok(false) => {}
                Err(e) => log::error!("music write failed: {e:#}"),
            }

            // Publish "now playing" for the UI.
            let np = st.listener.now_playing().map(|(key, source, playing, listened)| music::NowPlaying {
                title: key.title.clone(),
                artist: key.artist.clone(),
                album: key.album.clone(),
                source: crate::core::music::source_name(source),
                playing,
                listened_ms: listened,
                track_id: st.writer.play.filter(|_| listened >= crate::core::music::COUNT_AFTER_MS).map(|p| p.1),
            });
            *shared.music.lock().unwrap() = np;

            std::thread::sleep(POLL);
        }
        let ev = st.listener.stop(Utc::now().timestamp_millis());
        if let Err(e) = st.apply(ev) {
            log::error!("music flush on shutdown failed: {e:#}");
        }
    })?)
}
