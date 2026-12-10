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
use crate::db::{self, background as bg, queries::LiveSession, store};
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
    /// When the browser extension last reported a music site playing sound (ms).
    pub music_site_at: std::sync::atomic::AtomicI64,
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
            music_site_at: std::sync::atomic::AtomicI64::new(0),
        }
    }
}

const TICK: Duration = Duration::from_secs(1);
const CHECKPOINT_MS: i64 = 15_000;
/// Background apps are checked every this many ticks (a process snapshot each time).
const BG_EVERY: u64 = 5;

/// An open row in bg_sessions / afk_periods.
struct OpenRow {
    row: i64,
    last_seen: i64,
    saved: i64,
}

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
    /// Apps tracked in the background: app_id -> exe path (lower-case).
    bg_watch: HashMap<i64, String>,
    bg_open: HashMap<i64, OpenRow>,
    afk: Option<OpenRow>,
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
        self.bg_watch = bg::flagged_apps(&self.conn)?.into_iter().map(|(id, p)| (id, p.to_lowercase())).collect();
        Ok(())
    }

    /// Record AFK periods: no input for longer than the threshold while unlocked.
    fn track_afk(&mut self, afk: bool, locked: bool, now: i64, idle: i64) -> Result<()> {
        match (self.afk.as_mut(), afk) {
            (None, true) => {
                let start = now - idle;
                self.afk = Some(OpenRow { row: bg::start_afk(&self.conn, start, now)?, last_seen: now, saved: now });
            }
            (Some(a), true) => {
                a.last_seen = now;
                if now - a.saved >= CHECKPOINT_MS {
                    bg::touch_afk(&self.conn, a.row, now)?;
                    a.saved = now;
                }
            }
            (Some(a), false) => {
                // Back at the keyboard: AFK ended at the last input; locked: at the lock.
                let end = if locked { now } else { now - idle };
                bg::touch_afk(&self.conn, a.row, end.max(a.last_seen))?;
                self.afk = None;
            }
            (None, false) => {}
        }
        Ok(())
    }

    /// Time of apps flagged "track in background": counted while their process runs.
    fn track_background(&mut self, now: i64, paused: bool) -> Result<()> {
        let running = if paused || self.bg_watch.is_empty() {
            Default::default()
        } else {
            #[cfg(target_os = "windows")]
            {
                let names = self
                    .bg_watch
                    .values()
                    .filter_map(|p| p.rsplit(['\\', '/']).next().map(str::to_string))
                    .collect();
                win::running_paths(&names)
            }
            #[cfg(not(target_os = "windows"))]
            {
                std::collections::HashSet::<String>::new()
            }
        };
        for (&id, path) in &self.bg_watch {
            if !running.contains(path) {
                continue;
            }
            match self.bg_open.get_mut(&id) {
                Some(o) => {
                    o.last_seen = now;
                    if now - o.saved >= CHECKPOINT_MS {
                        bg::touch_bg(&self.conn, o.row, now)?;
                        o.saved = now;
                    }
                }
                None => {
                    let row = bg::start_bg(&self.conn, id, now)?;
                    self.bg_open.insert(id, OpenRow { row, last_seen: now, saved: now });
                }
            }
        }
        let stopped: Vec<i64> = self
            .bg_open
            .keys()
            .copied()
            .filter(|id| !self.bg_watch.get(id).is_some_and(|p| running.contains(p)))
            .collect();
        for id in stopped {
            let o = self.bg_open.remove(&id).unwrap();
            bg::touch_bg(&self.conn, o.row, o.last_seen)?;
        }
        Ok(())
    }

    /// Close open background / AFK rows at the last moment they were observed.
    fn close_intervals(&mut self, afk_end: Option<i64>) -> Result<()> {
        for (_, o) in self.bg_open.drain() {
            bg::touch_bg(&self.conn, o.row, o.last_seen)?;
        }
        if let Some(a) = self.afk.take() {
            bg::touch_afk(&self.conn, a.row, afk_end.unwrap_or(a.last_seen))?;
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
            self.close_intervals(Some(self.last_tick))?;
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
            keep_alive: (settings.keep_active_fullscreen && fullscreen) || settings.afk_keeps_time,
        };
        let events = self.sz.feed(&sample);
        self.apply(events, settings.track_titles)?;

        // "Away from PC" is recorded even when idle time is kept in the app.
        let fullscreen_keep = settings.keep_active_fullscreen && fullscreen;
        let afk = !settings.paused && !locked && !fullscreen_keep && idle >= self.sz.cfg.afk_ms;
        self.track_afk(afk, locked, now, idle)?;
        if self.ticks % BG_EVERY == 0 {
            self.track_background(now, settings.paused)?;
        }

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
        let now = Utc::now().timestamp_millis();
        if let Err(e) = self.close_intervals(Some(now)) {
            log::error!("closing background/AFK rows failed: {e:#}");
        }
        let _ = store::log_event(&self.conn, now, "stop");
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
        bg_watch: HashMap::new(),
        bg_open: HashMap::new(),
        afk: None,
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

#[cfg(test)]
mod tests {
    use super::*;

    fn tracker() -> Tracker {
        let conn = crate::db::open_in_memory().unwrap();
        Tracker {
            conn,
            shared: Arc::new(Shared::new(Settings::default())),
            sz: Sessionizer::new(Config::default()),
            apps: HashMap::new(),
            open_id: None,
            last_checkpoint: 0,
            was_locked: false,
            last_tick: 0,
            ticks: 0,
            libs: Vec::new(),
            open_app: None,
            fullscreen_secs: 0,
            bg_watch: HashMap::new(),
            bg_open: HashMap::new(),
            afk: None,
        }
    }

    fn afk_rows(t: &Tracker) -> Vec<(i64, i64)> {
        let mut st = t.conn.prepare("SELECT start_ms, end_ms FROM afk_periods ORDER BY id").unwrap();
        st.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().collect::<Result<_, _>>().unwrap()
    }

    #[test]
    fn afk_period_runs_from_last_input_to_return() {
        let mut t = tracker();
        let s = 1_000;
        // Last input at 100 s; threshold crossed at 280 s (idle 180 s).
        t.track_afk(false, false, 279 * s, 179 * s).unwrap();
        assert!(afk_rows(&t).is_empty());
        t.track_afk(true, false, 280 * s, 180 * s).unwrap();
        assert_eq!(afk_rows(&t), vec![(100 * s, 280 * s)]);
        for now in 281..=400 {
            t.track_afk(true, false, now * s, (now - 100) * s).unwrap();
        }
        // Back at 401 s (idle resets): ends at the new input.
        t.track_afk(false, false, 401 * s, 0).unwrap();
        assert_eq!(afk_rows(&t), vec![(100 * s, 401 * s)]);
        assert!(t.afk.is_none());

        // Locking while AFK ends the period at the lock.
        t.track_afk(true, false, 1000 * s, 200 * s).unwrap();
        t.track_afk(false, true, 1010 * s, 210 * s).unwrap();
        assert_eq!(afk_rows(&t)[1], (800 * s, 1010 * s));

        // Sleep: closed at the last tick seen.
        t.track_afk(true, false, 2000 * s, 200 * s).unwrap();
        t.track_afk(true, false, 2005 * s, 205 * s).unwrap();
        t.close_intervals(Some(2005 * s)).unwrap();
        assert_eq!(afk_rows(&t)[2], (1800 * s, 2005 * s));
    }
}
