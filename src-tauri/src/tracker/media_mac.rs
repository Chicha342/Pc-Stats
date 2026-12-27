//! "Now playing" on macOS, through mediaremote-adapter: Apple only lets its own
//! programs read it, so the bundled script runs inside `/usr/bin/perl` and prints
//! one JSON line per change. Only metadata is read, never audio.

use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use crate::core::music::{counts_as_music, is_browser_source, is_music_app, Observed, TrackKey};
use crate::core::nowplaying::{self, Track};

pub type Thumb = (Vec<u8>, String);

pub struct Media {
    child: Child,
    current: Arc<Mutex<Option<Track>>>,
    alive: Arc<AtomicBool>,
}

pub struct Sample {
    pub obs: Observed,
    pub thumb: Option<Thumb>,
}

impl Media {
    pub fn new() -> Option<Self> {
        // PC Stats.app/Contents/MacOS/<exe>
        let exe = std::env::current_exe().ok()?;
        let contents = exe.parent()?.parent()?;
        let script = contents.join("Resources/mediaremote-adapter.pl");
        let framework = contents.join("Frameworks/MediaRemoteAdapter.framework");
        if !script.exists() || !framework.exists() {
            return None;
        }
        let mut child = Command::new("/usr/bin/perl")
            .arg(script)
            .arg(framework)
            .args(["stream", "--no-diff", "--debounce=200"])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .ok()?;
        let out = child.stdout.take()?;
        let current = Arc::new(Mutex::new(None));
        let alive = Arc::new(AtomicBool::new(true));
        let (seen, running) = (current.clone(), alive.clone());
        std::thread::Builder::new()
            .name("now-playing".into())
            .spawn(move || {
                for line in BufReader::new(out).lines() {
                    let Ok(line) = line else { break };
                    if let Some(track) = nowplaying::parse_line(&line) {
                        *seen.lock().unwrap() = track;
                    }
                }
                running.store(false, Ordering::Relaxed);
            })
            .ok()?;
        Some(Self { child, current, alive })
    }

    /// False once the script has exited; the caller starts a new one later.
    pub fn alive(&self) -> bool {
        self.alive.load(Ordering::Relaxed)
    }

    pub fn sample(&self, allow_browsers: bool, music_site_playing: bool) -> Option<Sample> {
        if !self.alive() {
            return None;
        }
        let t = self.current.lock().unwrap().clone()?;
        let allowed = is_music_app(&t.source) || (allow_browsers && is_browser_source(&t.source));
        if !allowed || !counts_as_music(&t.source, &t.artist, &t.album, music_site_playing) {
            return None;
        }
        Some(Sample {
            obs: Observed {
                key: TrackKey { title: t.title, artist: t.artist, album: t.album },
                source: t.source,
                playing: t.playing,
                duration_ms: t.duration_ms,
            },
            thumb: t.artwork,
        })
    }
}

impl Drop for Media {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub fn read_thumb(t: &Thumb) -> Option<(Vec<u8>, String)> {
    Some(t.clone())
}
