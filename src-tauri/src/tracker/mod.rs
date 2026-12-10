//! Background tracker thread: samples the foreground window once a second,
//! feeds the sessionizer and writes sessions to SQLite.

pub mod alerts;
pub mod autostart;
pub mod games;
pub mod icon;
#[cfg(target_os = "windows")]
pub mod media;
pub mod music;
pub mod win;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::thread::JoinHandle;
use std::time::Duration;

use anyhow::Result;
use chrono::{Local, Utc};
use rusqlite::Connection;

use crate::core::games::{self as gamerules, Library};
use crate::core::sessionizer::{Config, Event, Sample, Sessionizer};
use crate::db::{self, queries::LiveSession, store};
use crate::settings::Settings;

/// State shared between the tracker thread and Tauri commands.
pub struct Shared {
    pub settings: RwLock<Settings>,
    pub live: Mutex<Option<LiveSession>>,
    /// Set when app rows change (ignored / renamed) so the tracker reloads its cache.
    pub apps_dirty: AtomicBool,
    pub stop: AtomicBool,
    /// Browser extension connection state (updated by the bridge thread).
    pub ext: Mutex<ExtStatus>,
    /// What is playing now (set by the music thread).
    pub music: Mutex<Option<crate::db::music::NowPlaying>>,
}

#[derive(Debug, Default, Clone)]
pub struct ExtStatus {
    pub last_seen: i64,
    pub browser: String,
    /// Set when the local port could not be opened.
    pub error: Option<String>,
}

impl Shared {
    pub fn new(settings: Settings) -> Self {
        Self {
            settings: RwLock::new(settings),
            live: Mutex::new(None),
            apps_dirty: AtomicBool::new(false),
            stop: AtomicBool::new(false),
            ext: Mutex::new(ExtStatus::default()),
            music: Mutex::new(None),
        }
    }
}

const TICK: Duration = Duration::from_secs(1);
const CHECKPOINT_MS: i64 = 15_000;

struct Tracker {
    conn: Connection,
    shared: Arc<Shared>,
    sz: Sessionizer,
    /// exe_path (lower-case) -> (app_id, ignored)
    apps: HashMap<String, (i64, bool)>,
    open_id: Option<i64>,
    last_checkpoint: i64,
    was_locked: bool,
    last_tick: i64,
    ticks: u64,
    /// Installed game folders (Steam / Epic / GOG), rescanned periodically.
    libs: Vec<Library>,
    /// App currently in the open session: (app_id, exe_path).
    open_app: Option<(i64, String)>,
    /// Seconds the open app has spent fullscreen (game heuristic).
    fullscreen_secs: u32,
}

impl Tracker {
    fn load_apps(&mut self) -> Result<()> {
        self.apps.clear();
        let mut st = self.conn.prepare("SELECT id, exe_path, ignored FROM apps")?;
        let rows = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)? != 0)))?;
        for row in rows {
            let (id, path, ignored) = row?;
            self.apps.insert(path.to_lowercase(), (id, ignored));
        }
        Ok(())
    }

    fn app_id(&mut self, exe_path: &str, now: i64) -> Result<i64> {
        let key = exe_path.to_lowercase();
        if let Some((id, _)) = self.apps.get(&key) {
            return Ok(*id);
        }
        let id = store::ensure_app(
            &self.conn,
            exe_path,
            || {
                #[cfg(target_os = "windows")]
                {
                    win::file_description(exe_path).unwrap_or_else(|| win::exe_stem_name(exe_path))
                }
                #[cfg(not(target_os = "windows"))]
                {
                    exe_path.to_string()
                }
            },
            now,
        )?;
        self.apps.insert(key, (id, false));
        self.classify(id, exe_path)?;
        Ok(id)
    }

    fn classify(&mut self, id: i64, exe_path: &str) -> Result<()> {
        if let Some(d) = gamerules::classify(exe_path, &self.libs) {
            if store::mark_game(&self.conn, id, d.source, d.name.as_deref())? {
                log::info!("detected game ({}) {exe_path}", d.source);
            }
        }
        Ok(())
    }

    fn rescan_games(&mut self) -> Result<()> {
        #[cfg(target_os = "windows")]
        {
            self.libs = games::scan_libraries();
        }
        for (id, path) in store::unclassified_apps(&self.conn)? {
            self.classify(id, &path)?;
        }
        Ok(())
    }

    fn is_ignored(&self, exe_path: &str) -> bool {
        self.apps.get(&exe_path.to_lowercase()).is_some_and(|(_, ign)| *ign)
    }

    fn apply(&mut self, events: Vec<Event>, title_ok: bool) -> Result<()> {
        for ev in events {
            match ev {
                Event::Close { end } => {
                    if let Some(id) = self.open_id.take() {
                        store::close_session(&mut self.conn, &Local, id, end)?;
                    }
                    self.open_app = None;
                    self.fullscreen_secs = 0;
                    *self.shared.live.lock().unwrap() = None;
                }
                Event::Open { app, title, start } => {
                    let app_id = self.app_id(&app, start)?;
                    let title = if title_ok { title.filter(|t| !t.is_empty()) } else { None };
                    self.open_id = Some(store::open_session(&self.conn, app_id, start, title.as_deref())?);
                    self.last_checkpoint = start;
                    self.open_app = Some((app_id, app.clone()));
                    self.fullscreen_secs = 0;
                    *self.shared.live.lock().unwrap() = Some(LiveSession { app_id, start, last_seen: start });
                }
            }
        }
        Ok(())
    }

    /// Extract a few missing icons per call (cheap, keeps ticks short).
    fn extract_icons(&mut self) -> Result<()> {
        for (id, path) in store::apps_missing_icon(&self.conn, 3)? {
            #[cfg(target_os = "windows")]
            let png = icon::icon_png(&path, 64);
            #[cfg(not(target_os = "windows"))]
            let png: Option<Vec<u8>> = { let _ = &path; None };
            store::set_icon(&self.conn, id, png.as_deref())?;
        }
        Ok(())
    }

    fn tick(&mut self) -> Result<()> {
        self.ticks += 1;
        if self.ticks % 10 == 2 {
            if let Err(e) = self.extract_icons() {
                log::warn!("icon extraction failed: {e:#}");
            }
        }
        if self.ticks % 600 == 0 {
            if let Err(e) = self.rescan_games() {
                log::warn!("game rescan failed: {e:#}");
            }
        }
        let now = Utc::now().timestamp_millis();
        let settings = self.shared.settings.read().unwrap().clone();
        self.sz.set_afk_ms(settings.afk_threshold_secs as i64 * 1000);

        if self.shared.apps_dirty.swap(false, Ordering::Relaxed) {
            self.load_apps()?;
        }

        // Sleep / hibernate shows up as a long gap between ticks.
        if self.last_tick > 0 && now - self.last_tick > self.sz.cfg.max_gap_ms {
            store::log_event(&self.conn, self.last_tick, "sleep")?;
            store::log_event(&self.conn, now, "resume")?;
        }
        self.last_tick = now;

        #[cfg(target_os = "windows")]
        let (locked, fg, idle, fullscreen) = (win::is_locked(), win::foreground(), win::idle_ms(), win::fullscreen_busy());
        #[cfg(not(target_os = "windows"))]
        let (locked, fg, idle, fullscreen): (bool, Option<win::Foreground>, i64, bool) = (false, None, 0, false);

        if locked != self.was_locked {
            store::log_event(&self.conn, now, if locked { "lock" } else { "unlock" })?;
            self.was_locked = locked;
        }

        let (app, title) = match fg {
            Some(f) if !settings.paused && !self.is_ignored(&f.exe_path) => (Some(f.exe_path), Some(f.title)),
            _ => (None, None),
        };
        let sample = Sample {
            at: now,
            app,
            title,
            idle_ms: idle,
            locked,
            keep_alive: settings.keep_active_fullscreen && fullscreen,
        };
        let events = self.sz.feed(&sample);
        self.apply(events, settings.track_titles)?;

        // Fullscreen heuristic: 2 minutes fullscreen in an unknown app => probably a game.
        if let (true, Some((id, exe))) = (fullscreen, self.open_app.clone()) {
            self.fullscreen_secs += 1;
            if self.fullscreen_secs == 120 && !gamerules::is_never_game(&exe) && store::mark_game(&self.conn, id, "fullscreen", None)? {
                log::info!("detected game (fullscreen) {exe}");
            }
        }

        if let (Some(id), Some(cur)) = (self.open_id, self.sz.current()) {
            let seen = cur.last_seen;
            if let Some(l) = self.shared.live.lock().unwrap().as_mut() {
                l.last_seen = seen;
            }
            if seen - self.last_checkpoint >= CHECKPOINT_MS {
                store::touch_session(&self.conn, id, seen)?;
                self.last_checkpoint = seen;
            }
        }
        Ok(())
    }

    fn shutdown(&mut self) {
        let ev = self.sz.flush();
        if let Err(e) = self.apply(ev, false) {
            log::error!("flush on shutdown failed: {e:#}");
        }
        let _ = store::log_event(&self.conn, Utc::now().timestamp_millis(), "stop");
    }
}

pub fn spawn(db_path: PathBuf, shared: Arc<Shared>) -> Result<JoinHandle<()>> {
    let mut conn = db::open(&db_path)?;
    let recovered = store::recover_open_sessions(&mut conn, &Local)?;
    if recovered > 0 {
        log::info!("recovered {recovered} open session(s)");
    }
    let now = Utc::now().timestamp_millis();
    store::log_event(&conn, now, "start")?;
    #[cfg(target_os = "windows")]
    store::log_boot_once(&conn, win::boot_time_ms(now))?;

    let mut t = Tracker {
        conn,
        shared: shared.clone(),
        sz: Sessionizer::new(Config::default()),
        apps: HashMap::new(),
        open_id: None,
        last_checkpoint: 0,
        #[cfg(target_os = "windows")]
        was_locked: win::is_locked(),
        #[cfg(not(target_os = "windows"))]
        was_locked: false,
        last_tick: 0,
        ticks: 0,
        libs: Vec::new(),
        open_app: None,
        fullscreen_secs: 0,
    };
    t.load_apps()?;
    t.rescan_games()?;

    Ok(std::thread::Builder::new().name("tracker".into()).spawn(move || {
        while !t.shared.stop.load(Ordering::Relaxed) {
            if let Err(e) = t.tick() {
                log::error!("tracker tick failed: {e:#}");
            }
            // Align to the next whole second.
            let ms = Utc::now().timestamp_subsec_millis() as u64;
            std::thread::sleep(TICK.saturating_sub(Duration::from_millis(ms)).max(Duration::from_millis(200)));
        }
        t.shutdown();
    })?)
}
