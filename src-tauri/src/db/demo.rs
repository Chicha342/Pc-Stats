//! Deterministic demo data: a plausible year of PC usage, written to a
//! separate database file so it never mixes with real tracking data.

use anyhow::Result;
use chrono::{Datelike, Duration, TimeZone, Timelike, Weekday};
use rusqlite::{params, Connection, OptionalExtension};

use super::store;

/// Small deterministic PRNG (xorshift64*), so demo data is reproducible.
pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Self(seed.max(1))
    }
    pub fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    /// Uniform in [0, 1).
    pub fn f(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 / (1u64 << 53) as f64
    }
    pub fn range(&mut self, lo: i64, hi: i64) -> i64 {
        lo + (self.f() * (hi - lo + 1) as f64) as i64
    }
    pub fn chance(&mut self, p: f64) -> bool {
        self.f() < p
    }
    /// Pick an index by weight.
    pub fn weighted(&mut self, weights: &[f64]) -> usize {
        let total: f64 = weights.iter().sum();
        let mut x = self.f() * total;
        for (i, w) in weights.iter().enumerate() {
            if x < *w {
                return i;
            }
            x -= w;
        }
        weights.len() - 1
    }
}

struct DemoApp {
    exe: &'static str,
    name: &'static str,
    cat: &'static str,
    game: bool,
    weight: f64,
}

const fn app(exe: &'static str, name: &'static str, cat: &'static str, weight: f64) -> DemoApp {
    DemoApp { exe, name, cat, game: false, weight }
}
const fn game(exe: &'static str, name: &'static str, weight: f64) -> DemoApp {
    DemoApp { exe, name, cat: "games", game: true, weight }
}

const APPS: &[DemoApp] = &[
    app("Code.exe", "Visual Studio Code", "work", 10.0),
    app("figma.exe", "Figma", "work", 3.0),
    app("WINWORD.EXE", "Microsoft Word", "work", 2.0),
    app("EXCEL.EXE", "Microsoft Excel", "work", 1.5),
    app("WindowsTerminal.exe", "Терминал Windows", "work", 3.0),
    app("slack.exe", "Slack", "work", 2.5),
    app("Notion.exe", "Notion", "work", 2.0),
    app("Obsidian.exe", "Obsidian", "study", 4.0),
    app("anki.exe", "Anki", "study", 2.0),
    app("SumatraPDF.exe", "SumatraPDF", "study", 1.5),
    app("Telegram.exe", "Telegram", "social", 8.0),
    app("Discord.exe", "Discord", "social", 6.0),
    app("WhatsApp.exe", "WhatsApp", "social", 1.5),
    app("Spotify.exe", "Spotify", "media", 4.0),
    app("vlc.exe", "VLC media player", "media", 2.0),
    app("obs64.exe", "OBS Studio", "media", 0.8),
    app("chrome.exe", "Google Chrome", "other", 9.0),
    app("explorer.exe", "Проводник", "other", 3.0),
    app("Notepads.exe", "Notepads", "other", 1.0),
    game("cs2.exe", "Counter-Strike 2", 7.0),
    game("dota2.exe", "Dota 2", 5.0),
    game("eldenring.exe", "ELDEN RING", 3.0),
    game("Minecraft.Windows.exe", "Minecraft", 2.5),
    game("Cyberpunk2077.exe", "Cyberpunk 2077", 2.0),
    game("RocketLeague.exe", "Rocket League", 1.5),
    game("Hollow Knight Silksong.exe", "Hollow Knight: Silksong", 2.0),
];

const CATS: &[&str] = &["work", "study", "social", "media", "games", "other"];

/// Category weights by context (order matches CATS).
fn cat_weights(weekend: bool, hour: u32, games_boost: f64) -> [f64; 6] {
    match (weekend, hour) {
        (false, 9..=12) | (false, 14..=17) => [0.62, 0.10, 0.10, 0.04, 0.02, 0.12],
        (false, 13) => [0.20, 0.05, 0.30, 0.15, 0.05, 0.25],
        (false, 18..=23) | (false, 0..=2) => [0.10, 0.12, 0.18, 0.18, 0.30 * games_boost, 0.12],
        (true, _) => [0.06, 0.06, 0.20, 0.20, 0.38 * games_boost, 0.10],
        _ => [0.25, 0.10, 0.20, 0.15, 0.10, 0.20],
    }
}

/// Session length range in minutes per category.
fn len_range(cat: &str) -> (i64, i64) {
    match cat {
        "work" => (8, 80),
        "study" => (12, 55),
        "games" => (25, 150),
        "social" => (2, 14),
        "media" => (5, 50),
        _ => (3, 28),
    }
}

pub struct Summary {
    pub days: usize,
    pub sessions: usize,
}

/// Fill an empty (freshly migrated) database with `days` days ending at `now`.
pub fn generate<Tz: TimeZone>(conn: &mut Connection, tz: &Tz, now_ms: i64, days: i64, seed: u64) -> Result<Summary> {
    let mut rng = Rng::new(seed);
    let today = crate::core::time::local_day(tz, now_ms);
    let first_day = today - Duration::days(days - 1);
    let (first_ms, _) = crate::core::time::day_bounds(tz, first_day);

    let tx = conn.transaction()?;
    // Apps
    let mut app_ids = Vec::with_capacity(APPS.len());
    for a in APPS {
        tx.execute(
            "INSERT INTO apps (exe_path, exe_name, display_name, category_id, is_game, game_source, icon_checked, first_seen, last_seen)
             VALUES (?1, ?2, ?3, (SELECT id FROM categories WHERE key = ?4), ?5, ?6, 1, ?7, ?7)",
            params![
                format!(r"C:\Demo\{}", a.exe),
                a.exe,
                a.name,
                a.cat,
                if a.game { 1 } else { 0 },
                if a.game { Some("demo") } else { None },
                first_ms
            ],
        )?;
        app_ids.push(tx.last_insert_rowid());
    }

    let mut sessions = 0usize;
    {
        let mut ins = tx.prepare(
            "INSERT INTO sessions (app_id, start_ms, end_ms, title, closed) VALUES (?1, ?2, ?3, NULL, 1)",
        )?;
        let mut ev = tx.prepare("INSERT INTO system_events (ts_ms, kind) VALUES (?1, ?2)")?;

        let mut day = first_day;
        while day <= today {
            let weekend = matches!(day.weekday(), Weekday::Sat | Weekday::Sun);
            // Seasonality: more games in winter and in summer holidays.
            let games_boost = match day.month() {
                12 | 1 | 2 => 1.4,
                6..=8 => 1.6,
                _ => 1.0,
            };
            // Occasional quiet days (travel, illness).
            // (kept out of the last two weeks so the first screen looks representative)
            let quiet = rng.chance(0.03) && (today - day).num_days() > 14;
            let target_min = if quiet {
                rng.range(40, 140)
            } else if weekend {
                rng.range(240, 620)
            } else {
                rng.range(330, 560)
            };

            let wake_h = if weekend { rng.range(9, 12) } else { rng.range(7, 9) };
            let local_start = day.and_hms_opt(wake_h as u32, rng.range(0, 59) as u32, 0).unwrap();
            let Some(start) = tz.from_local_datetime(&local_start).earliest() else {
                day = day.succ_opt().unwrap();
                continue;
            };
            let mut t = start.timestamp_millis();
            let bedtime = t + rng.range(14 * 60, 17 * 60) * 60_000;
            ev.execute(params![t - rng.range(1, 10) * 60_000, "boot"])?;

            let mut used = 0i64;
            let mut lunch_done = false;
            while used < target_min && t < bedtime && t < now_ms {
                let hour = tz.timestamp_millis_opt(t).earliest().unwrap().naive_local().hour();
                let ci = rng.weighted(&cat_weights(weekend, hour, games_boost));
                let cat = CATS[ci];
                let candidates: Vec<usize> = (0..APPS.len()).filter(|&i| APPS[i].cat == cat).collect();
                let weights: Vec<f64> = candidates.iter().map(|&i| APPS[i].weight).collect();
                let ai = candidates[rng.weighted(&weights)];
                let (lo, hi) = len_range(cat);
                let len_min = rng.range(lo, hi).min(target_min - used).max(1);
                let len_ms = len_min * 60_000 + rng.range(0, 59) * 1000;
                let end = (t + len_ms).min(now_ms);
                if end - t >= store::MIN_SESSION_MS {
                    ins.execute(params![app_ids[ai], t, end])?;
                    sessions += 1;
                }
                used += len_min;
                // Gap: quick switch, short break, or lunch.
                let gap_min = if !lunch_done && hour >= 13 && !weekend {
                    lunch_done = true;
                    rng.range(30, 70)
                } else if rng.chance(0.15) {
                    let g = rng.range(10, 45);
                    if rng.chance(0.6) {
                        ev.execute(params![end + g * 30_000, "unlock"])?;
                    }
                    g
                } else {
                    0
                };
                t = end + gap_min * 60_000 + rng.range(1, 20) * 1000;
            }
            day = day.succ_opt().unwrap();
        }
    }
    demo_sites(&tx, tz, &mut rng, app_ids[BROWSER])?;
    demo_music(&tx, &mut rng, first_ms)?;
    demo_goals(&tx, now_ms - 45 * 86_400_000)?;
    tx.commit()?;
    store::rebuild_aggregates(conn, tz)?;
    super::sites::rebuild_aggregates(conn, tz)?;
    super::music::rebuild_aggregates(conn, tz)?;
    Ok(Summary { days: days as usize, sessions })
}

/// Index of the browser in APPS (its sessions are split into websites).
const BROWSER: usize = 16;

/// (domain, category, weight) — which sites the demo browser visits.
const SITES: &[(&str, &str, f64)] = &[
    ("youtube.com", "media", 12.0),
    ("github.com", "work", 7.0),
    ("stackoverflow.com", "work", 3.0),
    ("docs.google.com", "work", 3.0),
    ("claude.ai", "work", 4.0),
    ("habr.com", "work", 2.0),
    ("ru.wikipedia.org", "study", 3.0),
    ("stepik.org", "study", 1.5),
    ("leetcode.com", "study", 1.5),
    ("vk.com", "social", 5.0),
    ("reddit.com", "social", 4.0),
    ("x.com", "social", 2.0),
    ("web.telegram.org", "social", 1.5),
    ("twitch.tv", "media", 4.0),
    ("kinopoisk.ru", "media", 2.0),
    ("music.yandex.ru", "media", 1.5),
    ("store.steampowered.com", "games", 2.0),
    ("ozon.ru", "other", 2.0),
    ("mail.google.com", "work", 2.5),
    ("translate.google.com", "other", 1.5),
];

/// Split every demo browser session into 1–12 minute visits to demo sites.
fn demo_sites<Tz: TimeZone>(tx: &rusqlite::Transaction, _tz: &Tz, rng: &mut Rng, browser_id: i64) -> Result<()> {
    let mut site_ids = Vec::with_capacity(SITES.len());
    for (d, cat, _) in SITES {
        tx.execute(
            "INSERT INTO sites (domain, category_id, first_seen, last_seen) VALUES (?1, (SELECT id FROM categories WHERE key = ?2), 0, 0)",
            params![d, cat],
        )?;
        site_ids.push(tx.last_insert_rowid());
    }
    let weights: Vec<f64> = SITES.iter().map(|s| s.2).collect();
    let sessions: Vec<(i64, i64)> = {
        let mut st = tx.prepare("SELECT start_ms, end_ms FROM sessions WHERE app_id = ?1")?;
        let rows = st.query_map([browser_id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.collect::<Result<_, _>>()?
    };
    let mut ins = tx.prepare("INSERT INTO site_sessions (site_id, start_ms, end_ms, browser) VALUES (?1, ?2, ?3, 'Chrome')")?;
    for (s, e) in sessions {
        let mut t = s;
        while e - t >= 5_000 {
            let len = (rng.range(60, 720) * 1000).min(e - t);
            ins.execute(params![site_ids[rng.weighted(&weights)], t, t + len])?;
            t += len;
        }
    }
    Ok(())
}

/// Invented artists and tracks (artist, album, [titles]) for the demo.
const ARTISTS: &[(&str, &str, &[&str])] = &[
    ("Neon Harbor", "Glass Tides", &["Glass Tides", "Afterglow Avenue", "Salt & Static", "Low Orbit", "Paper Moons"]),
    ("Северный Ветер", "Полярная ночь", &["Полярная ночь", "Огни трассы", "Тише, чем снег", "Маяк"]),
    ("Mira Kova", "Velvet Hours", &["Velvet Hours", "Slow Motion City", "Fever Dream", "Blue Hour"]),
    ("The Quiet Engines", "Overdrive", &["Overdrive", "Satellites", "Rust & Chrome", "Midnight Run", "Gravity"]),
    ("Лето в Киеве", "Тёплые дни", &["Тёплые дни", "Каштаны", "Подол", "Вечерний трамвай"]),
    ("Lumen Drift", "Focus Loops", &["Deep Work I", "Deep Work II", "Rain on Glass", "Flow State", "Late Library"]),
    ("Kaito Arc", "Pixel Garden", &["Pixel Garden", "Cherry Circuit", "Arcade Heart"]),
    ("Static Bloom", "Echo Chamber", &["Echo Chamber", "Wildfire", "Hollow Sky", "Undertow"]),
    ("Orchestra Solaris", "Epic Scores Vol. 2", &["Ascension", "The Last Stand", "Homeward", "Titan's Fall"]),
    ("Dasha Mint", "Сладкий шум", &["Сладкий шум", "Неон", "Стерео", "Кофе в 3 утра"]),
];

/// Music under ~35% of work/study/game sessions, mostly Spotify.
fn demo_music(tx: &rusqlite::Transaction, rng: &mut Rng, first_ms: i64) -> Result<()> {
    let mut tracks: Vec<(i64, i64)> = Vec::new(); // (id, duration)
    let mut weights: Vec<f64> = Vec::new();
    for (ai, (artist, album, titles)) in ARTISTS.iter().enumerate() {
        for (ti, title) in titles.iter().enumerate() {
            let dur = rng.range(150, 290) * 1000;
            tx.execute(
                "INSERT INTO tracks (title, artist, album, duration_ms, cover_checked, first_seen) VALUES (?1, ?2, ?3, ?4, 1, ?5)",
                params![title, artist, album, dur, first_ms],
            )?;
            tracks.push((tx.last_insert_rowid(), dur));
            // A few favourite artists and a hit per album.
            weights.push(1.0 / (ai as f64 + 1.5) * if ti == 0 { 2.5 } else { 1.0 });
        }
    }
    let sessions: Vec<(i64, i64)> = {
        let mut st = tx.prepare(
            "SELECT s.start_ms, s.end_ms FROM sessions s JOIN apps a ON a.id = s.app_id
             JOIN categories c ON c.id = a.category_id WHERE c.key IN ('work', 'study', 'games')",
        )?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.collect::<Result<_, _>>()?
    };
    let mut ins = tx.prepare("INSERT INTO plays (track_id, source, start_ms, end_ms, listened_ms) VALUES (?1, ?2, ?3, ?4, ?5)")?;
    for (s, e) in sessions {
        if !rng.chance(0.35) {
            continue;
        }
        let source = if rng.chance(0.88) { "Spotify.exe" } else { "Chrome" };
        let mut t = s;
        while t < e {
            let (id, dur) = tracks[rng.weighted(&weights)];
            // Sometimes skipped early (not a play), sometimes cut by the session end.
            let len = if rng.chance(0.12) { rng.range(5, 25) * 1000 } else { dur }.min(e - t);
            if len >= 30_000 {
                ins.execute(params![id, source, t, t + len, len])?;
            }
            t += len + rng.range(0, 3) * 1000;
        }
    }
    Ok(())
}

/// Bump when the generator changes so existing demo files are rebuilt.
pub const DEMO_VERSION: u32 = 4;

/// Fixed seed so the demo looks the same every time it is generated.
pub const DEMO_SEED: u64 = 0x5EED_2026;

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    #[test]
    fn generates_a_plausible_year() {
        let tz = FixedOffset::east_opt(2 * 3600).unwrap();
        let now = tz.with_ymd_and_hms(2026, 12, 10, 18, 0, 0).unwrap().timestamp_millis();
        let mut c = crate::db::open_in_memory().unwrap();
        let s = generate(&mut c, &tz, now, 365, DEMO_SEED).unwrap();
        assert!(s.sessions > 365 * 10, "sessions: {}", s.sessions);
        let (days, total): (i64, i64) =
            c.query_row("SELECT COUNT(DISTINCT day), SUM(ms) FROM daily_app", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert!(days >= 340, "days with data: {days}");
        let avg_h = total as f64 / days as f64 / 3_600_000.0;
        assert!((3.0..11.0).contains(&avg_h), "avg hours/day: {avg_h}");
        // Nothing in the future.
        let max_end: i64 = c.query_row("SELECT MAX(end_ms) FROM sessions", [], |r| r.get(0)).unwrap();
        assert!(max_end <= now);
        // hourly and per-app aggregates agree
        let hours: i64 = c.query_row("SELECT SUM(ms) FROM daily_hour", [], |r| r.get(0)).unwrap();
        assert_eq!(hours, total);
        // Site time equals browser time.
        assert_eq!(APPS[BROWSER].exe, "chrome.exe");
        let browser_ms: i64 = c
            .query_row("SELECT SUM(d.ms) FROM daily_app d JOIN apps a ON a.id = d.app_id WHERE a.exe_name = 'chrome.exe'", [], |r| r.get(0))
            .unwrap();
        let site_ms: i64 = c.query_row("SELECT SUM(ms) FROM daily_site", [], |r| r.get(0)).unwrap();
        assert!(site_ms > 0 && site_ms <= browser_ms, "sites {site_ms} vs browser {browser_ms}");
        // Music: plenty of counted plays, all at least 30 s.
        let (plays, short): (i64, i64) = c
            .query_row("SELECT COUNT(*), SUM(listened_ms < 30000) FROM plays", [], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap();
        assert!(plays > 2000 && short == 0, "plays {plays}, short {short}");
    }

    #[test]
    fn rng_is_deterministic() {
        let (mut a, mut b) = (Rng::new(42), Rng::new(42));
        for _ in 0..100 {
            assert_eq!(a.next_u64(), b.next_u64());
        }
    }
}


/// A few goals and limits so the Goals screen has streaks to show.
fn demo_goals(tx: &rusqlite::Transaction, created: i64) -> Result<()> {
    let id = |sql: &str| -> Result<Option<i64>> { Ok(tx.query_row(sql, [], |r| r.get(0)).optional()?) };
    let cat = |k: &str| id(&format!("SELECT id FROM categories WHERE key = '{k}'"));
    let goals: [(&str, &str, Option<i64>, i64, i64); 5] = [
        ("limit", "total", None, 9 * 60, 127),
        ("goal", "category", cat("work")?, 4 * 60, 0b0011111),
        ("limit", "category", cat("games")?, 90, 127),
        ("goal", "category", cat("study")?, 45, 127),
        ("limit", "site", id("SELECT id FROM sites WHERE domain = 'youtube.com'")?, 60, 127),
    ];
    for (kind, scope, target, minutes, weekdays) in goals {
        if scope != "total" && target.is_none() {
            continue;
        }
        tx.execute(
            "INSERT INTO goals (kind, scope, target_id, minutes, weekdays, notify, enabled, created_ms) VALUES (?1, ?2, ?3, ?4, ?5, 1, 1, ?6)",
            rusqlite::params![kind, scope, target, minutes, weekdays, created],
        )?;
    }
    Ok(())
}
