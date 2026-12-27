//! Listening state machine (pure, unit-tested).
//!
//! Fed with "what is playing" samples every ~2 s. A play counts once a track
//! has actually been *playing* for 30 s; after that its listened time keeps
//! growing until the track changes, stops for 10 minutes, or repeats.

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct TrackKey {
    pub title: String,
    pub artist: String,
    pub album: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Observed {
    pub key: TrackKey,
    pub source: String,
    pub playing: bool,
    pub duration_ms: Option<i64>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum MusicEvent {
    /// The current track just reached the 30 s threshold: create the play.
    Count { key: TrackKey, source: String, duration_ms: Option<i64>, start: i64, listened_ms: i64, at: i64 },
    /// More listened time for the counted play.
    Progress { delta_ms: i64, at: i64 },
}

pub const COUNT_AFTER_MS: i64 = 30_000;
/// A pause longer than this ends the play (resuming later is a new play).
pub const PAUSE_END_MS: i64 = 10 * 60_000;
/// Gaps between samples longer than this (sleep, stalled thread) add nothing.
pub const MAX_STEP_MS: i64 = 5_000;
/// Flush listened time to the database at least this often.
pub const FLUSH_MS: i64 = 15_000;

#[derive(Debug)]
struct Current {
    key: TrackKey,
    source: String,
    duration_ms: Option<i64>,
    start: i64,
    listened: i64,
    counted: bool,
    pending: i64,
    playing: bool,
    last_playing_at: i64,
}

#[derive(Debug, Default)]
pub struct Listener {
    cur: Option<Current>,
    last_at: Option<i64>,
}

impl Listener {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn now_playing(&self) -> Option<(&TrackKey, &str, bool, i64)> {
        self.cur.as_ref().map(|c| (&c.key, c.source.as_str(), c.playing, c.listened))
    }

    fn flush(cur: &mut Current, at: i64, out: &mut Vec<MusicEvent>) {
        if cur.counted && cur.pending > 0 {
            out.push(MusicEvent::Progress { delta_ms: cur.pending, at });
            cur.pending = 0;
        }
    }

    fn end_current(&mut self, at: i64) -> Vec<MusicEvent> {
        let mut out = Vec::new();
        if let Some(mut c) = self.cur.take() {
            if !c.counted && c.listened >= COUNT_AFTER_MS {
                // Reached the threshold exactly at the end.
                out.push(MusicEvent::Count {
                    key: c.key.clone(),
                    source: c.source.clone(),
                    duration_ms: c.duration_ms,
                    start: c.start,
                    listened_ms: c.listened,
                    at,
                });
            } else {
                Self::flush(&mut c, at, &mut out);
            }
        }
        out
    }

    /// Credit time since the last sample to what was playing.
    fn advance(&mut self, at: i64) {
        let step = match self.last_at {
            Some(prev) if (0..=MAX_STEP_MS).contains(&(at - prev)) => at - prev,
            _ => 0,
        };
        self.last_at = Some(at);
        if let Some(c) = self.cur.as_mut() {
            if c.playing {
                c.listened += step;
                c.pending += step;
                c.last_playing_at = at;
            }
        }
    }

    /// End the current play (pause tracking, shutdown), flushing its time.
    pub fn stop(&mut self, at: i64) -> Vec<MusicEvent> {
        self.advance(at);
        self.end_current(at)
    }

    pub fn feed(&mut self, at: i64, obs: Option<Observed>) -> Vec<MusicEvent> {
        self.advance(at);
        let mut out = Vec::new();

        // Does the current play end?
        let ends = match (&self.cur, &obs) {
            (None, _) => false,
            (Some(_), None) => true,
            (Some(c), Some(o)) => {
                o.key != c.key
                    || o.source != c.source
                    || (!o.playing && at - c.last_playing_at > PAUSE_END_MS)
                    // Same track looped: a new play once a full length has been heard again.
                    || c.duration_ms.is_some_and(|d| d >= COUNT_AFTER_MS && c.listened >= d + 5_000)
            }
        };
        if ends {
            out.extend(self.end_current(at));
        }

        if let Some(c) = self.cur.as_mut() {
            if let Some(o) = &obs {
                c.playing = o.playing;
                if c.duration_ms.is_none() {
                    c.duration_ms = o.duration_ms;
                }
            }
            if !c.counted && c.listened >= COUNT_AFTER_MS {
                c.counted = true;
                c.pending = 0;
                out.push(MusicEvent::Count {
                    key: c.key.clone(),
                    source: c.source.clone(),
                    duration_ms: c.duration_ms,
                    start: c.start,
                    listened_ms: c.listened,
                    at,
                });
            } else if c.pending >= FLUSH_MS {
                Self::flush(c, at, &mut out);
            }
        } else if let Some(o) = obs.filter(|o| o.playing) {
            self.cur = Some(Current {
                key: o.key,
                source: o.source,
                duration_ms: o.duration_ms,
                start: at,
                listened: 0,
                counted: false,
                pending: 0,
                playing: true,
                last_playing_at: at,
            });
        }
        out
    }
}

/// Friendly player name from a media session's AppUserModelID.
pub fn source_name(aumid: &str) -> String {
    let a = aumid.to_ascii_lowercase();
    let known: &[(&str, &str)] = &[
        ("spotify", "Spotify"),
        ("chrome", "Google Chrome"),
        ("msedge", "Microsoft Edge"),
        ("edgemac", "Microsoft Edge"),
        ("com.apple.safari", "Safari"),
        ("com.apple.music", "Apple Music"),
        ("thebrowser", "Arc"),
        ("firefox", "Firefox"),
        ("308046b0af4a39cb", "Firefox"),
        ("opera", "Opera"),
        ("yandex", "Яндекс"),
        ("brave", "Brave"),
        ("vivaldi", "Vivaldi"),
        ("zunemusic", "Медиаплеер"),
        ("applemusic", "Apple Music"),
        ("itunes", "iTunes"),
        ("aimp", "AIMP"),
        ("foobar", "foobar2000"),
        ("musicbee", "MusicBee"),
        ("deezer", "Deezer"),
        ("tidal", "TIDAL"),
        ("vlc", "VLC"),
        ("telegram", "Telegram"),
        ("discord", "Discord"),
    ];
    if let Some((_, n)) = known.iter().find(|(k, _)| a.contains(k)) {
        return n.to_string();
    }
    // "Foo.exe" → "Foo", "Publisher.App_hash!App" → "App"
    let base = aumid.rsplit('!').next().unwrap_or(aumid);
    let base = base.rsplit(['\\', '/']).next().unwrap_or(base);
    base.trim_end_matches(".exe").trim_end_matches(".EXE").to_string()
}

/// Desktop players and music services that only play music.
const MUSIC_APPS: [&str; 25] = [
    "spotify", "aimp", "foobar2000", "musicbee", "winamp", "itunes", "applemusic", "deezer", "tidal",
    "yandex.music", "yandexmusic", "ru.yandex.desktop.music", "amazonmusic", "zunemusic", "mediamonkey",
    "dopamine", "clementine", "strawberry", "audacious", "soundcloud", "youtube-music", "youtubemusic", "cider", "vk.music", "com.apple.music",
];

/// Sites whose sound is music (matched as the host or a subdomain of it).
const MUSIC_SITES: [&str; 14] = [
    "music.youtube.com", "soundcloud.com", "open.spotify.com", "deezer.com", "tidal.com", "music.apple.com",
    "bandcamp.com", "mixcloud.com", "zvuk.com", "music.vk.com", "music.mts.ru", "pandora.com", "boom.ru", "audiomack.com",
];

pub fn is_music_app(aumid: &str) -> bool {
    let a = aumid.to_ascii_lowercase();
    MUSIC_APPS.iter().any(|k| a.contains(k))
}

pub fn is_music_site(host: &str) -> bool {
    let h = host.trim().trim_end_matches('.').to_ascii_lowercase();
    let h = h.split(':').next().unwrap_or("");
    // Yandex Music lives on music.yandex.ru / .com / .by / .kz ...
    if h.starts_with("music.yandex.") {
        return true;
    }
    MUSIC_SITES.iter().any(|d| h == *d || h.ends_with(&format!(".{d}")))
}

/// Whether a media session counts as music.
/// - Music apps (Spotify, AIMP, ...) always do; other desktop apps (video players,
///   messengers, games) never do.
/// - Browsers do when the extension saw a music site playing sound recently, or,
///   without that, when the track has both an artist and an album (YouTube Music,
///   Yandex Music set an album; ordinary YouTube videos do not).
pub fn counts_as_music(source: &str, artist: &str, album: &str, music_site_playing: bool) -> bool {
    if is_music_app(source) {
        return true;
    }
    if is_browser_source(source) {
        return music_site_playing || (!artist.trim().is_empty() && !album.trim().is_empty());
    }
    false
}

pub fn is_browser_source(aumid: &str) -> bool {
    let a = aumid.to_ascii_lowercase();
    ["chrome", "msedge", "edgemac", "safari", "firefox", "308046b0af4a39cb", "opera", "yandex", "brave", "vivaldi", "browser"]
        .iter()
        .any(|k| a.contains(k))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_music_counts() {
        assert!(counts_as_music("Spotify.exe", "", "", false));
        assert!(counts_as_music("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "A", "", false));
        assert!(counts_as_music("ru.yandex.desktop.music", "A", "B", false));
        assert!(!counts_as_music("VideoLAN.VLC", "A", "B", true));
        assert!(!counts_as_music("Telegram.TelegramDesktop", "A", "B", true));
        // Browser: YouTube video (channel, no album) vs YouTube Music (album) vs a music site playing.
        assert!(!counts_as_music("Chrome", "Some Channel", "", false));
        assert!(counts_as_music("MSEdge", "Artist", "Album", false));
        assert!(counts_as_music("308046B0AF4A39CB", "Artist", "", true));
        assert!(is_music_site("music.youtube.com") && is_music_site("m.soundcloud.com") && is_music_site("music.yandex.ru"));
        assert!(!is_music_site("www.youtube.com") && !is_music_site("notsoundcloud.com") && !is_music_site("vk.com"));
    }

    fn obs(title: &str, playing: bool) -> Option<Observed> {
        Some(Observed {
            key: TrackKey { title: title.into(), artist: "A".into(), album: "X".into() },
            source: "Spotify.exe".into(),
            playing,
            duration_ms: Some(200_000),
        })
    }

    /// Feed one sample every 2 s from `from` to `to` (exclusive), collecting events.
    fn run(l: &mut Listener, from: i64, to: i64, o: Option<Observed>) -> Vec<MusicEvent> {
        let mut ev = Vec::new();
        let mut t = from;
        while t < to {
            ev.extend(l.feed(t, o.clone()));
            t += 2_000;
        }
        ev
    }

    fn total(ev: &[MusicEvent]) -> i64 {
        ev.iter()
            .map(|e| match e {
                MusicEvent::Count { listened_ms, .. } => *listened_ms,
                MusicEvent::Progress { delta_ms, .. } => *delta_ms,
            })
            .sum()
    }

    #[test]
    fn counts_after_30_seconds_only() {
        let mut l = Listener::new();
        let mut ev = run(&mut l, 1_000, 21_000, obs("short", true)); // 20 s
        ev.extend(run(&mut l, 21_000, 101_000, obs("long", true))); // 80 s
        ev.extend(l.stop(101_000));
        let counts: Vec<_> = ev.iter().filter_map(|e| if let MusicEvent::Count { key, .. } = e { Some(key.title.clone()) } else { None }).collect();
        assert_eq!(counts, vec!["long".to_string()]);
        assert_eq!(total(&ev), 80_000);
    }

    #[test]
    fn pause_does_not_count_and_short_pause_keeps_play() {
        let mut l = Listener::new();
        let mut ev = run(&mut l, 0, 20_000, obs("t", true));
        ev.extend(run(&mut l, 20_000, 80_000, obs("t", false))); // 1 min paused
        ev.extend(run(&mut l, 80_000, 100_000, obs("t", true)));
        ev.extend(l.stop(100_000));
        assert_eq!(ev.iter().filter(|e| matches!(e, MusicEvent::Count { .. })).count(), 1);
        assert_eq!(total(&ev), 40_000);
    }

    #[test]
    fn long_pause_ends_play() {
        let mut l = Listener::new();
        let mut ev = run(&mut l, 0, 40_000, obs("t", true));
        ev.extend(run(&mut l, 40_000, 40_000 + PAUSE_END_MS + 10_000, obs("t", false)));
        ev.extend(run(&mut l, 700_000, 740_000, obs("t", true)));
        ev.extend(l.stop(740_000));
        assert_eq!(ev.iter().filter(|e| matches!(e, MusicEvent::Count { .. })).count(), 2);
    }

    #[test]
    fn sleep_gap_adds_nothing_and_repeat_is_new_play() {
        let mut l = Listener::new();
        let mut ev = run(&mut l, 0, 10_000, obs("t", true));
        ev.extend(run(&mut l, 3_600_000, 3_640_000, obs("t", true))); // woke up an hour later
        assert_eq!(total(&ev) + l.cur.as_ref().unwrap().pending, 8_000 + 38_000);
        // loop the 200 s track for 400 s → 2 plays
        let mut l = Listener::new();
        let mut ev = run(&mut l, 0, 400_000, obs("loop", true));
        ev.extend(l.stop(400_000));
        assert_eq!(ev.iter().filter(|e| matches!(e, MusicEvent::Count { .. })).count(), 2);
    }

    #[test]
    fn player_names() {
        assert_eq!(source_name("Spotify.exe"), "Spotify");
        assert_eq!(source_name("308046B0AF4A39CB"), "Firefox");
        assert_eq!(source_name("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic"), "Медиаплеер");
        assert_eq!(source_name("C:\\Apps\\Strawberry.exe"), "Strawberry");
        assert!(is_browser_source("Chrome"));
        assert!(!is_browser_source("Spotify.exe"));
    }
}

#[cfg(test)]
mod mac_tests {
    use super::*;

    #[test]
    fn mac_bundle_ids() {
        assert!(counts_as_music("com.apple.Music", "A", "", false));
        assert_eq!(source_name("com.apple.Music"), "Apple Music");
        assert!(is_browser_source("com.apple.Safari") && is_browser_source("com.microsoft.edgemac"));
        assert_eq!(source_name("com.apple.Safari"), "Safari");
        assert_eq!(source_name("com.microsoft.edgemac"), "Microsoft Edge");
        assert!(!counts_as_music("com.apple.podcasts", "A", "B", true));
    }
}
