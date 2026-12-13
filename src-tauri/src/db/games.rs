//! Games screen: totals, favourite game, plays (merged sessions), records.

use std::collections::HashMap;

use anyhow::Result;
use chrono::TimeZone;
use rusqlite::{params, Connection};
use serde::Serialize;

use super::apps::{DayPoint, DayRange};
use super::queries::LiveSession;
use crate::core::games::{merge_plays, GAME_AUTO, GAME_USER_YES, PLAY_GAP_MS};
use crate::core::time;

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GameRow {
    pub id: i64,
    pub name: String,
    pub source: Option<String>,
    pub color: Option<String>,
    pub has_icon: bool,
    pub ms: i64,
    /// Plays = sessions merged across short gaps (≈ launches).
    pub plays: i64,
    pub longest_ms: i64,
    pub days_active: i64,
    pub last_played: i64,
    pub completed_at: Option<i64>,
}

/// A game the user marked as completed (all time, newest first).
#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CompletedGame {
    pub id: i64,
    pub name: String,
    pub has_icon: bool,
    pub completed_at: i64,
    /// Play time up to the completion mark.
    pub play_ms: i64,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LongestPlay {
    pub game_id: i64,
    pub name: String,
    pub start_ms: i64,
    pub ms: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamesSummary {
    pub total_ms: i64,
    /// All tracked time in the range, for the "share of screen time" figure.
    pub screen_ms: i64,
    pub plays: i64,
    pub games: Vec<GameRow>,
    pub daily: Vec<DayPoint>,
    pub longest: Option<LongestPlay>,
    pub live_game_id: Option<i64>,
    pub completed: Vec<CompletedGame>,
    /// Games completed within the range.
    pub completed_in_range: i64,
}

pub fn summary<Tz: TimeZone>(conn: &Connection, tz: &Tz, range: &DayRange, live: Option<LiveSession>) -> Result<GamesSummary> {
    let (from, to) = (
        chrono::NaiveDate::parse_from_str(&range.from, "%Y-%m-%d")?,
        chrono::NaiveDate::parse_from_str(&range.to, "%Y-%m-%d")?,
    );
    anyhow::ensure!(from <= to, "invalid range");
    let (from_ms, _) = time::day_bounds(tz, from);
    let (_, to_ms) = time::day_bounds(tz, to);

    // Game metadata
    let mut meta: HashMap<i64, GameRow> = HashMap::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT a.id, COALESCE(a.alias, a.display_name), a.game_source, c.color, a.icon IS NOT NULL, a.completed_at
             FROM apps a LEFT JOIN categories c ON c.id = a.category_id
             WHERE a.is_game IN (?1, ?2) AND a.ignored = 0",
        )?;
        let rows = st.query_map(params![GAME_AUTO, GAME_USER_YES], |r| {
            Ok(GameRow {
                id: r.get(0)?,
                name: r.get(1)?,
                source: r.get(2)?,
                color: r.get(3)?,
                has_icon: r.get(4)?,
                ms: 0,
                plays: 0,
                longest_ms: 0,
                days_active: 0,
                last_played: 0,
                completed_at: r.get(5)?,
            })
        })?;
        for row in rows {
            let g = row?;
            meta.insert(g.id, g);
        }
    }

    // Raw sessions of games, clipped to the range.
    let mut per_game: HashMap<i64, Vec<(i64, i64)>> = HashMap::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT s.app_id, s.start_ms, s.end_ms FROM sessions s JOIN apps a ON a.id = s.app_id
             WHERE a.is_game IN (?1, ?2) AND a.ignored = 0 AND s.closed = 1 AND s.end_ms > ?3 AND s.start_ms < ?4
             ORDER BY s.start_ms",
        )?;
        let rows = st.query_map(params![GAME_AUTO, GAME_USER_YES, from_ms, to_ms], |r| {
            Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?))
        })?;
        for row in rows {
            let (id, s, e) = row?;
            per_game.entry(id).or_default().push((s.max(from_ms), e.min(to_ms)));
        }
    }
    let mut live_game_id = None;
    if let Some(l) = live.filter(|l| meta.contains_key(&l.app_id) && l.last_seen > from_ms && l.start < to_ms) {
        per_game.entry(l.app_id).or_default().push((l.start.max(from_ms), l.last_seen.min(to_ms)));
        live_game_id = Some(l.app_id);
    }

    let mut daily_map: HashMap<String, i64> = HashMap::new();
    let mut longest: Option<LongestPlay> = None;
    let mut total_plays = 0;
    for (id, sessions) in &per_game {
        let Some(g) = meta.get_mut(id) else { continue };
        let mut days = std::collections::HashSet::new();
        for &(s, e) in sessions {
            for (d, ms) in time::split_by_day(tz, s, e) {
                *daily_map.entry(time::day_key(d)).or_default() += ms;
                days.insert(d);
            }
            g.ms += e - s;
            g.last_played = g.last_played.max(e);
        }
        let plays = merge_plays(sessions, PLAY_GAP_MS);
        g.plays = plays.len() as i64;
        total_plays += g.plays;
        g.days_active = days.len() as i64;
        for (s, _, active) in plays {
            g.longest_ms = g.longest_ms.max(active);
            if longest.as_ref().is_none_or(|l| active > l.ms) {
                longest = Some(LongestPlay { game_id: g.id, name: g.name.clone(), start_ms: s, ms: active });
            }
        }
    }

    let mut games: Vec<GameRow> = meta.into_values().filter(|g| g.ms > 0).collect();
    games.sort_by(|a, b| b.ms.cmp(&a.ms));

    let daily: Vec<DayPoint> = from
        .iter_days()
        .take_while(|d| *d <= to)
        .map(|d| {
            let k = time::day_key(d);
            DayPoint { ms: *daily_map.get(&k).unwrap_or(&0), day: k }
        })
        .collect();

    let mut screen_ms: i64 = conn.query_row(
        "SELECT COALESCE(SUM(d.ms), 0) FROM daily_app d JOIN apps a ON a.id = d.app_id
         WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0",
        params![range.from, range.to],
        |r| r.get(0),
    )?;
    if let Some(l) = live {
        screen_ms += time::split_by_hour(tz, l.start, l.last_seen)
            .iter()
            .filter(|b| b.day >= from && b.day <= to)
            .map(|b| b.ms)
            .sum::<i64>();
    }

    let completed: Vec<CompletedGame> = {
        let mut st = conn.prepare_cached(
            "SELECT a.id, COALESCE(a.alias, a.display_name), a.icon IS NOT NULL, a.completed_at,
                    (SELECT COALESCE(SUM(MIN(s.end_ms, a.completed_at) - s.start_ms), 0) FROM sessions s
                     WHERE s.app_id = a.id AND s.closed = 1 AND s.start_ms < a.completed_at)
             FROM apps a WHERE a.completed_at IS NOT NULL AND a.is_game IN (?1, ?2) AND a.ignored = 0
             ORDER BY a.completed_at DESC",
        )?;
        let rows = st.query_map(params![GAME_AUTO, GAME_USER_YES], |r| {
            Ok(CompletedGame { id: r.get(0)?, name: r.get(1)?, has_icon: r.get(2)?, completed_at: r.get(3)?, play_ms: r.get(4)? })
        })?;
        rows.collect::<Result<_, _>>()?
    };
    let completed_in_range = completed.iter().filter(|g| g.completed_at >= from_ms && g.completed_at < to_ms).count() as i64;

    Ok(GamesSummary {
        completed,
        completed_in_range,
        total_ms: games.iter().map(|g| g.ms).sum(),
        screen_ms,
        plays: total_plays,
        games,
        daily,
        longest,
        live_game_id,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::store;
    use chrono::FixedOffset;

    #[test]
    fn plays_records_and_favourite() {
        let tz = FixedOffset::east_opt(2 * 3600).unwrap();
        let at = |d: u32, h: u32, m: u32| tz.with_ymd_and_hms(2026, 3, d, h, m, 0).unwrap().timestamp_millis();
        let mut c = crate::db::open_in_memory().unwrap();
        let cs = store::ensure_app(&c, r"C:\g\cs2.exe", || "CS2".into(), 0).unwrap();
        let ow = store::ensure_app(&c, r"C:\g\ow.exe", || "OW".into(), 0).unwrap();
        let code = store::ensure_app(&c, r"C:\code.exe", || "Code".into(), 0).unwrap();
        assert!(store::mark_game(&c, cs, "known", Some("Counter-Strike 2")).unwrap());
        store::set_game_by_user(&c, ow, true).unwrap();
        for (app, s, e) in [
            (cs, at(1, 20, 0), at(1, 21, 0)),
            (cs, at(1, 21, 5), at(1, 22, 0)), // alt-tab: same play
            (cs, at(2, 20, 0), at(2, 20, 30)),
            (ow, at(2, 18, 0), at(2, 19, 0)),
            (code, at(2, 9, 0), at(2, 12, 0)),
        ] {
            let id = store::open_session(&c, app, s, None).unwrap();
            store::close_session(&mut c, &tz, id, e).unwrap();
        }
        let r = DayRange { from: "2026-03-01".into(), to: "2026-03-02".into() };
        let s = summary(&c, &tz, &r, None).unwrap();
        assert_eq!(s.games[0].name, "Counter-Strike 2");
        assert_eq!(s.games[0].ms, (60 + 55 + 30) * 60_000);
        assert_eq!(s.games[0].plays, 2);
        assert_eq!(s.games[0].days_active, 2);
        assert_eq!(s.plays, 3);
        let l = s.longest.unwrap();
        assert_eq!((l.game_id, l.ms), (cs, 115 * 60_000));
        assert_eq!(s.screen_ms, (60 + 55 + 30 + 60 + 180) * 60_000);
        assert_eq!(s.daily[1].ms, 90 * 60_000);
        assert!(s.completed.is_empty());

        // "Прошёл" on day 2 at 20:15: play time counts up to the mark.
        store::set_completed(&c, cs, true, at(2, 20, 15)).unwrap();
        store::set_completed(&c, cs, true, at(3, 0, 0)).unwrap(); // a second click keeps the first date
        let s = summary(&c, &tz, &r, None).unwrap();
        assert_eq!(s.completed.len(), 1);
        assert_eq!((s.completed[0].id, s.completed[0].completed_at), (cs, at(2, 20, 15)));
        assert_eq!(s.completed[0].play_ms, (60 + 55 + 15) * 60_000);
        assert_eq!(s.completed_in_range, 1);
        assert_eq!(s.games[0].completed_at, Some(at(2, 20, 15)));
        let d = crate::db::apps::detail(&c, &tz, cs, &r, None).unwrap().unwrap();
        assert_eq!(d.completed_play_ms, Some((60 + 55 + 15) * 60_000));
        store::set_completed(&c, cs, false, 0).unwrap();
        assert!(summary(&c, &tz, &r, None).unwrap().completed.is_empty());
    }

    #[test]
    fn user_no_overrides_auto() {
        let c = crate::db::open_in_memory().unwrap();
        let id = store::ensure_app(&c, r"C:\x.exe", || "X".into(), 0).unwrap();
        store::set_game_by_user(&c, id, false).unwrap();
        assert!(!store::mark_game(&c, id, "fullscreen", None).unwrap());
    }
}
