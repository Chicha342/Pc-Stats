//! Turns 1-second samples of "what is in the foreground" into sessions.
//!
//! Pure state machine — no WinAPI, no clock — so every edge case is testable:
//! app switches, AFK (idle time is trimmed back to the last input),
//! screen lock, sleep/hibernate (detected as a gap between samples),
//! ignored apps and clock jumps.

#[derive(Debug, Clone, PartialEq)]
pub struct Sample {
    /// Wall-clock time of the sample, UTC ms.
    pub at: i64,
    /// Foreground app (exe path) or None (desktop, no window, ignored app, paused).
    pub app: Option<String>,
    pub title: Option<String>,
    /// Milliseconds since the last keyboard/mouse input.
    pub idle_ms: i64,
    pub locked: bool,
    /// Keep counting while idle (media playing, fullscreen video/game).
    pub keep_alive: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    Open { app: String, title: Option<String>, start: i64 },
    Close { end: i64 },
}

#[derive(Debug, Clone, Copy)]
pub struct Config {
    pub afk_ms: i64,
    /// A larger gap between samples means the PC slept or the process stalled.
    pub max_gap_ms: i64,
}

impl Default for Config {
    fn default() -> Self {
        Self { afk_ms: 3 * 60_000, max_gap_ms: 15_000 }
    }
}

#[derive(Debug, Clone)]
pub struct Current {
    pub app: String,
    pub start: i64,
    pub last_seen: i64,
}

#[derive(Debug, Default)]
pub struct Sessionizer {
    pub cfg: Config,
    cur: Option<Current>,
    last_at: Option<i64>,
}

impl Sessionizer {
    pub fn new(cfg: Config) -> Self {
        Self { cfg, cur: None, last_at: None }
    }

    pub fn current(&self) -> Option<&Current> {
        self.cur.as_ref()
    }

    pub fn set_afk_ms(&mut self, ms: i64) {
        self.cfg.afk_ms = ms.max(10_000);
    }

    fn close(&mut self, end: i64, out: &mut Vec<Event>) {
        if let Some(c) = self.cur.take() {
            out.push(Event::Close { end: end.max(c.start) });
        }
    }

    pub fn feed(&mut self, s: &Sample) -> Vec<Event> {
        let mut out = Vec::new();

        // Sleep / hibernate / stalled thread / clock moved backwards:
        // the session ended at the last moment we actually saw it.
        if let Some(last) = self.last_at {
            let gap = s.at - last;
            if gap > self.cfg.max_gap_ms || gap < 0 {
                if let Some(seen) = self.cur.as_ref().map(|c| c.last_seen) {
                    self.close(seen, &mut out);
                }
            }
        }
        self.last_at = Some(s.at);

        let idle = s.idle_ms >= self.cfg.afk_ms && !s.keep_alive;
        let active_app = match (&s.app, s.locked, idle) {
            (Some(app), false, false) => Some(app),
            _ => None,
        };

        match active_app {
            None => {
                if self.cur.is_some() {
                    // AFK: activity really stopped at the last input.
                    let end = if idle && !s.locked { s.at - s.idle_ms } else { s.at };
                    self.close(end, &mut out);
                }
            }
            Some(app) => {
                let same = self.cur.as_ref().is_some_and(|c| &c.app == app);
                if same {
                    self.cur.as_mut().unwrap().last_seen = s.at;
                } else {
                    self.close(s.at, &mut out);
                    self.cur = Some(Current { app: app.clone(), start: s.at, last_seen: s.at });
                    out.push(Event::Open { app: app.clone(), title: s.title.clone(), start: s.at });
                }
            }
        }
        out
    }

    /// App shutdown / tracking paused: close at the last observed moment.
    pub fn flush(&mut self) -> Vec<Event> {
        let mut out = Vec::new();
        if let Some(seen) = self.cur.as_ref().map(|c| c.last_seen) {
            self.close(seen, &mut out);
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const T0: i64 = 1_770_000_000_000;

    fn s(at_s: i64, app: Option<&str>) -> Sample {
        Sample { at: T0 + at_s * 1000, app: app.map(String::from), title: None, idle_ms: 0, locked: false, keep_alive: false }
    }
    fn open(app: &str, at_s: i64) -> Event {
        Event::Open { app: app.into(), title: None, start: T0 + at_s * 1000 }
    }
    fn close(at_s: i64) -> Event {
        Event::Close { end: T0 + at_s * 1000 }
    }

    /// Feed samples once per second; returns all events.
    fn run(z: &mut Sessionizer, samples: impl IntoIterator<Item = Sample>) -> Vec<Event> {
        samples.into_iter().flat_map(|x| z.feed(&x)).collect()
    }

    #[test]
    fn switch_between_apps() {
        let mut z = Sessionizer::new(Config::default());
        let ev = run(&mut z, (0..10).map(|i| s(i, Some(if i < 5 { "code.exe" } else { "chrome.exe" }))));
        assert_eq!(ev, vec![open("code.exe", 0), close(5), open("chrome.exe", 5)]);
        assert_eq!(z.flush(), vec![close(9)]);
    }

    #[test]
    fn afk_is_trimmed_back_to_last_input() {
        let mut z = Sessionizer::new(Config { afk_ms: 180_000, ..Default::default() });
        let mut ev = run(&mut z, [s(0, Some("a.exe"))]);
        // User stops touching input at t=60; idle grows; threshold crossed at t=240.
        for t in 1..=300 {
            let mut x = s(t, Some("a.exe"));
            x.idle_ms = if t > 60 { (t - 60) * 1000 } else { 0 };
            ev.extend(z.feed(&x));
        }
        assert_eq!(ev, vec![open("a.exe", 0), close(60)]);
        // User returns at t=301 → new session starts then, idle time not counted.
        assert_eq!(z.feed(&s(301, Some("a.exe"))), vec![open("a.exe", 301)]);
    }

    #[test]
    fn keep_alive_suppresses_afk() {
        let mut z = Sessionizer::new(Config { afk_ms: 10_000, ..Default::default() });
        let ev = run(
            &mut z,
            (0..60).map(|t| {
                let mut x = s(t, Some("vlc.exe"));
                x.idle_ms = t * 1000;
                x.keep_alive = true;
                x
            }),
        );
        assert_eq!(ev, vec![open("vlc.exe", 0)]);
    }

    #[test]
    fn lock_closes_and_unlock_reopens() {
        let mut z = Sessionizer::new(Config::default());
        let mut ev = run(&mut z, (0..5).map(|t| s(t, Some("a.exe"))));
        let mut l = s(5, Some("a.exe"));
        l.locked = true;
        ev.extend(z.feed(&l));
        ev.extend(z.feed(&s(6, Some("a.exe"))));
        assert_eq!(ev, vec![open("a.exe", 0), close(5), open("a.exe", 6)]);
    }

    #[test]
    fn sleep_gap_closes_at_last_seen() {
        let mut z = Sessionizer::new(Config::default());
        let mut ev = run(&mut z, (0..=10).map(|t| s(t, Some("a.exe"))));
        // PC slept for an hour; first sample after resume.
        ev.extend(z.feed(&s(3610, Some("a.exe"))));
        assert_eq!(ev, vec![open("a.exe", 0), close(10), open("a.exe", 3610)]);
    }

    #[test]
    fn clock_going_backwards_closes_session() {
        let mut z = Sessionizer::new(Config::default());
        let mut ev = run(&mut z, (0..=10).map(|t| s(t, Some("a.exe"))));
        ev.extend(z.feed(&s(5, Some("a.exe"))));
        assert_eq!(ev, vec![open("a.exe", 0), close(10), open("a.exe", 5)]);
    }

    #[test]
    fn no_foreground_app_closes() {
        let mut z = Sessionizer::new(Config::default());
        let ev = run(&mut z, [s(0, Some("a.exe")), s(1, Some("a.exe")), s(2, None), s(3, None)]);
        assert_eq!(ev, vec![open("a.exe", 0), close(2)]);
    }

    #[test]
    fn afk_end_never_before_start() {
        let mut z = Sessionizer::new(Config { afk_ms: 10_000, ..Default::default() });
        // Session opens while user has already been idle 9 s, then crosses threshold.
        let mut a = s(0, Some("a.exe"));
        a.idle_ms = 9_000;
        let mut b = s(2, Some("a.exe"));
        b.idle_ms = 11_000;
        let ev = run(&mut z, [a, b]);
        assert_eq!(ev, vec![open("a.exe", 0), close(0)]);
    }
}
