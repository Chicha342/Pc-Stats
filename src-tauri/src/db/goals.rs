//! Goals and limits, their streaks, notifications, and the productivity score.

use std::collections::HashMap;

use anyhow::{ensure, Result};
use chrono::{Datelike, Duration, NaiveDate, TimeZone};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::apps::DayRange;
use super::queries::LiveSession;
use crate::core::time;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GoalInput {
    /// "limit" (at most) or "goal" (at least).
    pub kind: String,
    /// "total" | "category" | "app" | "site"
    pub scope: String,
    pub target_id: Option<i64>,
    pub minutes: i64,
    /// Bit 0 = Monday .. bit 6 = Sunday.
    pub weekdays: i64,
    pub notify: bool,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Goal {
    pub id: i64,
    #[serde(flatten)]
    pub input: GoalInput,
    pub created_ms: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoalDay {
    pub day: String,
    pub ms: i64,
    /// "met" | "missed" | "off" (weekday not tracked) | "before" (goal didn't exist) | "today"
    pub state: &'static str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoalStatus {
    #[serde(flatten)]
    pub goal: Goal,
    pub target_name: Option<String>,
    pub target_key: Option<String>,
    pub target_color: Option<String>,
    pub target_has_icon: bool,
    pub today_ms: i64,
    pub active_today: bool,
    /// Goal reached / limit exceeded today.
    pub reached_today: bool,
    /// Days in a row the goal was kept (today counts once it is decided).
    pub streak: i64,
    pub best_streak: i64,
    /// Kept days / tracked days since creation (completed days only).
    pub kept_days: i64,
    pub tracked_days: i64,
    /// Last 14 days, oldest first.
    pub history: Vec<GoalDay>,
}

fn validate(g: &GoalInput) -> Result<()> {
    ensure!(matches!(g.kind.as_str(), "limit" | "goal"), "bad kind");
    ensure!(matches!(g.scope.as_str(), "total" | "category" | "app" | "site"), "bad scope");
    ensure!((g.scope == "total") == g.target_id.is_none(), "target required");
    ensure!((1..=1440).contains(&g.minutes), "minutes out of range");
    ensure!((1..=127).contains(&g.weekdays), "no weekdays");
    Ok(())
}

pub fn create(conn: &Connection, g: &GoalInput, now_ms: i64) -> Result<i64> {
    validate(g)?;
    conn.execute(
        "INSERT INTO goals (kind, scope, target_id, minutes, weekdays, notify, enabled, created_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![g.kind, g.scope, g.target_id, g.minutes, g.weekdays, g.notify, g.enabled, now_ms],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, g: &GoalInput) -> Result<()> {
    validate(g)?;
    let old = get(conn, id)?;
    conn.execute(
        "UPDATE goals SET kind = ?2, scope = ?3, target_id = ?4, minutes = ?5, weekdays = ?6, notify = ?7, enabled = ?8 WHERE id = ?1",
        params![id, g.kind, g.scope, g.target_id, g.minutes, g.weekdays, g.notify, g.enabled],
    )?;
    // A changed threshold may deserve a fresh notification today.
    if old.map(|o| o.input.minutes != g.minutes || o.input.kind != g.kind || o.input.target_id != g.target_id).unwrap_or(false) {
        conn.execute("DELETE FROM goal_alerts WHERE goal_id = ?1", [id])?;
    }
    Ok(())
}

pub fn delete(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM goals WHERE id = ?1", [id])?;
    Ok(())
}

fn row(r: &rusqlite::Row) -> rusqlite::Result<Goal> {
    Ok(Goal {
        id: r.get(0)?,
        input: GoalInput {
            kind: r.get(1)?,
            scope: r.get(2)?,
            target_id: r.get(3)?,
            minutes: r.get(4)?,
            weekdays: r.get(5)?,
            notify: r.get(6)?,
            enabled: r.get(7)?,
        },
        created_ms: r.get(8)?,
    })
}

const COLS: &str = "id, kind, scope, target_id, minutes, weekdays, notify, enabled, created_ms";

pub fn get(conn: &Connection, id: i64) -> Result<Option<Goal>> {
    Ok(conn.query_row(&format!("SELECT {COLS} FROM goals WHERE id = ?1"), [id], row).optional()?)
}

pub fn list(conn: &Connection) -> Result<Vec<Goal>> {
    let mut st = conn.prepare_cached(&format!("SELECT {COLS} FROM goals ORDER BY enabled DESC, kind DESC, id"))?;
    let rows = st.query_map([], row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn active_on(weekdays: i64, d: NaiveDate) -> bool {
    weekdays & (1 << d.weekday().num_days_from_monday()) != 0
}

/// Daily ms of a goal's scope between two days (inclusive), without the live session.
fn daily_ms(conn: &Connection, g: &GoalInput, from: &str, to: &str) -> Result<HashMap<String, i64>> {
    let (sql, target) = match g.scope.as_str() {
        "total" => (
            "SELECT d.day, SUM(d.ms) FROM daily_app d JOIN apps a ON a.id = d.app_id
             WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0 AND ?3 IS NULL GROUP BY d.day",
            None,
        ),
        "category" => (
            "SELECT d.day, SUM(d.ms) FROM daily_app d JOIN apps a ON a.id = d.app_id
             WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0 AND a.category_id = ?3 GROUP BY d.day",
            g.target_id,
        ),
        "app" => ("SELECT day, SUM(ms) FROM daily_app WHERE day BETWEEN ?1 AND ?2 AND app_id = ?3 GROUP BY day", g.target_id),
        _ => ("SELECT day, SUM(ms) FROM daily_site WHERE day BETWEEN ?1 AND ?2 AND site_id = ?3 GROUP BY day", g.target_id),
    };
    let mut st = conn.prepare_cached(sql)?;
    let rows = st.query_map(params![from, to, target], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Part of the live (not yet aggregated) session that belongs to this goal today.
fn live_ms<Tz: TimeZone>(conn: &Connection, tz: &Tz, g: &GoalInput, today: NaiveDate, live: Option<LiveSession>) -> Result<i64> {
    let Some(l) = live else { return Ok(0) };
    let applies = match g.scope.as_str() {
        "total" => conn.query_row("SELECT ignored = 0 FROM apps WHERE id = ?1", [l.app_id], |r| r.get::<_, bool>(0)).optional()?.unwrap_or(false),
        "category" => conn
            .query_row("SELECT ignored = 0 AND category_id IS ?2 FROM apps WHERE id = ?1", params![l.app_id, g.target_id], |r| r.get::<_, bool>(0))
            .optional()?
            .unwrap_or(false),
        "app" => Some(l.app_id) == g.target_id,
        _ => false,
    };
    if !applies {
        return Ok(0);
    }
    let (s, e) = time::day_bounds(tz, today);
    Ok((l.last_seen.min(e) - l.start.max(s)).max(0))
}

fn kept(g: &GoalInput, ms: i64) -> bool {
    let target = g.minutes * 60_000;
    if g.kind == "limit" {
        ms <= target
    } else {
        ms >= target
    }
}

fn target_meta(conn: &Connection, g: &GoalInput) -> Result<(Option<String>, Option<String>, Option<String>, bool)> {
    let Some(id) = g.target_id else { return Ok((None, None, None, false)) };
    let r = match g.scope.as_str() {
        "category" => conn
            .query_row("SELECT name, key, color FROM categories WHERE id = ?1", [id], |r| {
                Ok((r.get::<_, Option<String>>(0)?, Some(r.get::<_, String>(1)?), Some(r.get::<_, String>(2)?), false))
            })
            .optional()?,
        "app" => conn
            .query_row(
                "SELECT COALESCE(a.alias, a.display_name), NULL, c.color, a.icon IS NOT NULL FROM apps a
                 LEFT JOIN categories c ON c.id = a.category_id WHERE a.id = ?1",
                [id],
                |r| Ok((Some(r.get::<_, String>(0)?), None, r.get::<_, Option<String>>(2)?, r.get::<_, bool>(3)?)),
            )
            .optional()?,
        _ => conn
            .query_row(
                "SELECT COALESCE(s.alias, s.domain), NULL, c.color FROM sites s LEFT JOIN categories c ON c.id = s.category_id WHERE s.id = ?1",
                [id],
                |r| Ok((Some(r.get::<_, String>(0)?), None, r.get::<_, Option<String>>(2)?, false)),
            )
            .optional()?,
    };
    Ok(r.unwrap_or((None, None, None, false)))
}

const HISTORY_DAYS: i64 = 14;
const STREAK_WINDOW: i64 = 400;

pub fn status<Tz: TimeZone>(conn: &Connection, tz: &Tz, goal: Goal, now_ms: i64, live: Option<LiveSession>) -> Result<GoalStatus> {
    let g = &goal.input;
    let today = time::local_day(tz, now_ms);
    let created = time::local_day(tz, goal.created_ms).min(today);
    let from = (today - Duration::days(STREAK_WINDOW)).max(created).min(today - Duration::days(HISTORY_DAYS - 1));
    let ms = daily_ms(conn, g, &time::day_key(from), &time::day_key(today))?;
    let day_ms = |d: NaiveDate| *ms.get(&time::day_key(d)).unwrap_or(&0);

    let today_ms = day_ms(today) + live_ms(conn, tz, g, today, live)?;
    let active_today = active_on(g.weekdays, today);

    // Completed days since creation.
    let (mut cur, mut best, mut kept_days, mut tracked) = (0i64, 0i64, 0i64, 0i64);
    let start = created.max(today - Duration::days(STREAK_WINDOW));
    for d in start.iter_days().take_while(|d| *d < today) {
        if !active_on(g.weekdays, d) {
            continue;
        }
        tracked += 1;
        if kept(g, day_ms(d)) {
            kept_days += 1;
            cur += 1;
            best = best.max(cur);
        } else {
            cur = 0;
        }
    }
    // Today: a reached goal counts now; an exceeded limit breaks the streak now.
    if active_today {
        if g.kind == "goal" && kept(g, today_ms) {
            cur += 1;
        } else if g.kind == "limit" && !kept(g, today_ms) {
            cur = 0;
        }
        best = best.max(cur);
    }

    let history = (0..HISTORY_DAYS)
        .rev()
        .map(|i| {
            let d = today - Duration::days(i);
            let m = if d == today { today_ms } else { day_ms(d) };
            let state = if d < created {
                "before"
            } else if !active_on(g.weekdays, d) {
                "off"
            } else if d == today {
                if g.kind == "goal" && kept(g, m) {
                    "met"
                } else if g.kind == "limit" && !kept(g, m) {
                    "missed"
                } else {
                    "today"
                }
            } else if kept(g, m) {
                "met"
            } else {
                "missed"
            };
            GoalDay { day: time::day_key(d), ms: m, state }
        })
        .collect();

    let (target_name, target_key, target_color, target_has_icon) = target_meta(conn, g)?;
    let reached_today = today_ms >= g.minutes * 60_000;
    Ok(GoalStatus {
        goal,
        target_name,
        target_key,
        target_color,
        target_has_icon,
        today_ms,
        active_today,
        reached_today,
        streak: cur,
        best_streak: best,
        kept_days,
        tracked_days: tracked,
        history,
    })
}

pub fn statuses<Tz: TimeZone>(conn: &Connection, tz: &Tz, now_ms: i64, live: Option<LiveSession>) -> Result<Vec<GoalStatus>> {
    list(conn)?.into_iter().map(|g| status(conn, tz, g, now_ms, live)).collect()
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Alert {
    pub goal_id: i64,
    pub kind: String,
    pub scope: String,
    pub target_name: Option<String>,
    pub target_key: Option<String>,
    /// 80 = close to the limit, 100 = limit reached / goal done.
    pub level: i64,
    pub minutes: i64,
    pub today_ms: i64,
}

/// Notifications due now. Each (goal, day, level) is returned once; reaching
/// two levels at once reports only the higher one.
pub fn due_alerts<Tz: TimeZone>(conn: &Connection, tz: &Tz, now_ms: i64, live: Option<LiveSession>) -> Result<Vec<Alert>> {
    let today = time::local_day(tz, now_ms);
    let day = time::day_key(today);
    let mut out = Vec::new();
    for goal in list(conn)? {
        let g = &goal.input;
        if !g.enabled || !g.notify || !active_on(g.weekdays, today) {
            continue;
        }
        let ms = daily_ms(conn, g, &day, &day)?.get(&day).copied().unwrap_or(0) + live_ms(conn, tz, g, today, live)?;
        let target = g.minutes * 60_000;
        let levels: &[i64] = if g.kind == "limit" { &[80, 100] } else { &[100] };
        let mut fresh = None;
        for &lv in levels {
            if ms * 100 >= target * lv {
                let n = conn.execute("INSERT OR IGNORE INTO goal_alerts (goal_id, day, level) VALUES (?1, ?2, ?3)", params![goal.id, day, lv])?;
                if n > 0 {
                    fresh = Some(lv);
                }
            }
        }
        if let Some(level) = fresh {
            let (target_name, target_key, _, _) = target_meta(conn, g)?;
            out.push(Alert { goal_id: goal.id, kind: g.kind.clone(), scope: g.scope.clone(), target_name, target_key, level, minutes: g.minutes, today_ms: ms });
        }
    }
    // Old rows are useless; keep the table tiny.
    conn.execute("DELETE FROM goal_alerts WHERE day < ?1", [time::day_key(today - Duration::days(7))])?;
    Ok(out)
}

// ---------- productivity ----------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayScore {
    pub day: String,
    pub score: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Productivity {
    /// 0..100 for the whole range; None with less than 5 minutes of data.
    pub score: Option<i64>,
    pub productive_ms: i64,
    pub neutral_ms: i64,
    pub distracting_ms: i64,
    pub daily: Vec<DayScore>,
    /// Score of the same-length range just before.
    pub prev_score: Option<i64>,
}

const MIN_MS: i64 = 5 * 60_000;

/// Category weights are -2..2. Score = 50 + 50 · Σ(ms·w) / (2 · Σms):
/// only "very productive" time gives 100, only "very distracting" gives 0.
fn score(weighted: i64, total: i64) -> Option<i64> {
    (total >= MIN_MS).then(|| (50.0 + 50.0 * weighted as f64 / (2.0 * total as f64)).round().clamp(0.0, 100.0) as i64)
}

pub fn productivity<Tz: TimeZone>(conn: &Connection, tz: &Tz, range: &DayRange, live: Option<LiveSession>) -> Result<Productivity> {
    let (from, to) = range.dates()?;
    let days = (to - from).num_days() + 1;
    let mut per_day: HashMap<String, (i64, i64)> = HashMap::new(); // (weighted, total)
    let (mut prod, mut neutral, mut distr) = (0i64, 0i64, 0i64);
    let mut add = |day: String, ms: i64, w: i64, count: bool| {
        let e = per_day.entry(day).or_default();
        e.0 += ms * w;
        e.1 += ms;
        if count {
            match w.signum() {
                1 => prod += ms,
                -1 => distr += ms,
                _ => neutral += ms,
            }
        }
    };
    let prev_from = from - Duration::days(days);
    {
        let mut st = conn.prepare_cached(
            "SELECT d.day, d.ms, COALESCE(c.productivity, 0) FROM daily_app d JOIN apps a ON a.id = d.app_id
             LEFT JOIN categories c ON c.id = a.category_id WHERE d.day BETWEEN ?1 AND ?2 AND a.ignored = 0",
        )?;
        let to_key = time::day_key(to);
        let from_key = time::day_key(from);
        for r in st.query_map(params![time::day_key(prev_from), to_key], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?)))? {
            let (day, ms, w) = r?;
            let inside = day >= from_key;
            add(day, ms, w, inside);
        }
    }
    if let Some(l) = live {
        let (s, _) = time::day_bounds(tz, from);
        let (_, e) = time::day_bounds(tz, to);
        let w: Option<i64> = conn
            .query_row(
                "SELECT COALESCE(c.productivity, 0) FROM apps a LEFT JOIN categories c ON c.id = a.category_id WHERE a.id = ?1 AND a.ignored = 0",
                [l.app_id],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(w) = w {
            for b in time::split_by_hour(tz, l.start.max(s), l.last_seen.min(e)) {
                add(time::day_key(b.day), b.ms, w, true);
            }
        }
    }
    let sum = |a: NaiveDate, b: NaiveDate| {
        a.iter_days().take_while(|d| *d <= b).fold((0, 0), |acc, d| {
            let v = per_day.get(&time::day_key(d)).copied().unwrap_or((0, 0));
            (acc.0 + v.0, acc.1 + v.1)
        })
    };
    let (w, t) = sum(from, to);
    let (pw, pt) = sum(prev_from, from.pred_opt().unwrap());
    let daily = from
        .iter_days()
        .take_while(|d| *d <= to)
        .map(|d| {
            let k = time::day_key(d);
            let (w, t) = per_day.get(&k).copied().unwrap_or((0, 0));
            DayScore { day: k, score: score(w, t) }
        })
        .collect();
    Ok(Productivity { score: score(w, t), productive_ms: prod, neutral_ms: neutral, distracting_ms: distr, daily, prev_score: score(pw, pt) })
}

// ---------- targets for the editor ----------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub id: i64,
    pub name: String,
    pub key: Option<String>,
    pub color: Option<String>,
    pub has_icon: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Targets {
    pub categories: Vec<Target>,
    pub apps: Vec<Target>,
    pub sites: Vec<Target>,
}

pub fn targets(conn: &Connection) -> Result<Targets> {
    let q = |sql: &str| -> Result<Vec<Target>> {
        let mut st = conn.prepare(sql)?;
        let rows = st.query_map([], |r| Ok(Target { id: r.get(0)?, name: r.get(1)?, key: r.get(2)?, color: r.get(3)?, has_icon: r.get(4)? }))?;
        Ok(rows.collect::<Result<_, _>>()?)
    };
    Ok(Targets {
        categories: q("SELECT id, COALESCE(name, key), key, color, 0 FROM categories ORDER BY sort, id")?,
        apps: q("SELECT a.id, COALESCE(a.alias, a.display_name), NULL, c.color, a.icon IS NOT NULL FROM apps a
                 LEFT JOIN categories c ON c.id = a.category_id
                 LEFT JOIN (SELECT app_id, SUM(ms) ms FROM daily_app GROUP BY app_id) u ON u.app_id = a.id
                 WHERE a.ignored = 0 ORDER BY COALESCE(u.ms, 0) DESC LIMIT 300")?,
        sites: q("SELECT s.id, COALESCE(s.alias, s.domain), NULL, c.color, 0 FROM sites s
                  LEFT JOIN categories c ON c.id = s.category_id
                  LEFT JOIN (SELECT site_id, SUM(ms) ms FROM daily_site GROUP BY site_id) u ON u.site_id = s.id
                  WHERE s.ignored = 0 ORDER BY COALESCE(u.ms, 0) DESC LIMIT 300")?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::store;
    use chrono::FixedOffset;

    fn tz() -> FixedOffset {
        FixedOffset::east_opt(0).unwrap()
    }
    fn at(d: u32, h: u32) -> i64 {
        tz().with_ymd_and_hms(2026, 3, d, h, 0, 0).unwrap().timestamp_millis()
    }
    /// Use `app` for `mins` minutes on day `d` (March 2026, Mon 2 .. Sun 8).
    fn use_app(c: &mut Connection, app: i64, d: u32, mins: i64) {
        let s = at(d, 10);
        let id = store::open_session(c, app, s, None).unwrap();
        store::close_session(c, &tz(), id, s + mins * 60_000).unwrap();
    }
    fn input(kind: &str, scope: &str, target: Option<i64>, minutes: i64) -> GoalInput {
        GoalInput { kind: kind.into(), scope: scope.into(), target_id: target, minutes, weekdays: 127, notify: true, enabled: true }
    }

    #[test]
    fn validation() {
        let c = crate::db::open_in_memory().unwrap();
        assert!(create(&c, &input("limit", "app", None, 30), 0).is_err());
        assert!(create(&c, &input("limit", "total", Some(1), 30), 0).is_err());
        assert!(create(&c, &input("limit", "total", None, 0), 0).is_err());
        assert!(create(&c, &input("nope", "total", None, 30), 0).is_err());
        assert!(create(&c, &GoalInput { weekdays: 0, ..input("goal", "total", None, 30) }, 0).is_err());
        assert!(create(&c, &input("goal", "total", None, 30), 0).is_ok());
    }

    #[test]
    fn limit_streak_and_history() {
        let mut c = crate::db::open_in_memory().unwrap();
        let game = store::ensure_app(&c, r"C:\g\game.exe", || "Game".into(), 0).unwrap();
        // Mon 2: 50 (ok), Tue 3: 70 (over), Wed 4: 10, Thu 5: 0 (pc off), Fri 6 = today: 40
        for (d, m) in [(2, 50), (3, 70), (4, 10), (6, 40)] {
            use_app(&mut c, game, d, m);
        }
        let id = create(&c, &input("limit", "app", Some(game), 60), at(2, 8)).unwrap();
        let s = status(&c, &tz(), get(&c, id).unwrap().unwrap(), at(6, 20), None).unwrap();
        assert_eq!(s.today_ms, 40 * 60_000);
        assert_eq!((s.streak, s.best_streak), (2, 2), "Wed + Thu after Tuesday's miss");
        assert_eq!((s.kept_days, s.tracked_days), (3, 4));
        assert_eq!(s.target_name.as_deref(), Some("Game"));
        let states: Vec<_> = s.history.iter().rev().take(6).map(|h| h.state).collect();
        assert_eq!(states, vec!["today", "met", "met", "missed", "met", "before"]);

        // Live session pushes today over the limit → streak broken now.
        let live = LiveSession { app_id: game, start: at(6, 21), last_seen: at(6, 21) + 30 * 60_000 };
        let s = status(&c, &tz(), get(&c, id).unwrap().unwrap(), at(6, 22), Some(live)).unwrap();
        assert_eq!(s.today_ms, 70 * 60_000);
        assert!(s.reached_today);
        assert_eq!(s.streak, 0);
        assert_eq!(s.history.last().unwrap().state, "missed");
    }

    #[test]
    fn goal_streak_skips_off_weekdays() {
        let mut c = crate::db::open_in_memory().unwrap();
        let code = store::ensure_app(&c, r"C:\c\code.exe", || "Code".into(), 0).unwrap();
        let work: i64 = c.query_row("SELECT id FROM categories WHERE key = 'work'", [], |r| r.get(0)).unwrap();
        c.execute("UPDATE apps SET category_id = ?1 WHERE id = ?2", params![work, code]).unwrap();
        // Fri 6, Mon 9 reached; weekend off; today Tue 10 not yet.
        for (d, m) in [(6, 130), (9, 125), (10, 30)] {
            use_app(&mut c, code, d, m);
        }
        let g = GoalInput { weekdays: 0b0011111, ..input("goal", "category", Some(work), 120) };
        let id = create(&c, &g, at(6, 8)).unwrap();
        let s = status(&c, &tz(), get(&c, id).unwrap().unwrap(), at(10, 12), None).unwrap();
        assert_eq!(s.streak, 2, "weekend doesn't break it");
        assert_eq!(s.target_key.as_deref(), Some("work"));
        assert!(!s.reached_today);
        let s = status(&c, &tz(), get(&c, id).unwrap().unwrap(), at(10, 23), Some(LiveSession { app_id: code, start: at(10, 20), last_seen: at(10, 22) })).unwrap();
        assert_eq!(s.streak, 3, "reached today counts");
    }

    #[test]
    fn alerts_fire_once_per_level() {
        let mut c = crate::db::open_in_memory().unwrap();
        let game = store::ensure_app(&c, r"C:\g\game.exe", || "Game".into(), 0).unwrap();
        create(&c, &input("limit", "total", None, 100), at(1, 0)).unwrap();
        use_app(&mut c, game, 2, 50);
        assert!(due_alerts(&c, &tz(), at(2, 12), None).unwrap().is_empty());
        let live = |mins: i64| Some(LiveSession { app_id: game, start: at(2, 13), last_seen: at(2, 13) + mins * 60_000 });
        let a = due_alerts(&c, &tz(), at(2, 14), live(35)).unwrap();
        assert_eq!(a.len(), 1);
        assert_eq!((a[0].level, a[0].today_ms), (80, 85 * 60_000));
        assert!(due_alerts(&c, &tz(), at(2, 14), live(40)).unwrap().is_empty(), "80% only once");
        let a = due_alerts(&c, &tz(), at(2, 15), live(60)).unwrap();
        assert_eq!(a[0].level, 100);
        assert!(due_alerts(&c, &tz(), at(2, 15), live(90)).unwrap().is_empty());
        // Next day starts fresh; jumping straight past 100% reports only 100.
        use_app(&mut c, game, 3, 150);
        let a = due_alerts(&c, &tz(), at(3, 20), None).unwrap();
        assert_eq!(a.iter().map(|a| a.level).collect::<Vec<_>>(), vec![100]);
    }

    #[test]
    fn productivity_score() {
        let mut c = crate::db::open_in_memory().unwrap();
        let cat = |k: &str| -> i64 { c.query_row("SELECT id FROM categories WHERE key = ?1", [k], |r| r.get(0)).unwrap() };
        let (work, games, media) = (cat("work"), cat("games"), cat("media"));
        let mk = |c: &Connection, n: &str, cat: i64| {
            let id = store::ensure_app(c, &format!(r"C:\x\{n}.exe"), || n.into(), 0).unwrap();
            c.execute("UPDATE apps SET category_id = ?1 WHERE id = ?2", params![cat, id]).unwrap();
            id
        };
        let (w, g, m) = (mk(&c, "w", work), mk(&c, "g", games), mk(&c, "m", media));
        use_app(&mut c, w, 2, 60);
        use_app(&mut c, g, 3, 60);
        use_app(&mut c, m, 4, 60);
        use_app(&mut c, w, 1, 1); // previous period, below the 5-minute floor
        let p = productivity(&c, &tz(), &DayRange { from: "2026-03-02".into(), to: "2026-03-04".into() }, None).unwrap();
        let scores: Vec<_> = p.daily.iter().map(|d| d.score).collect();
        assert_eq!(scores, vec![Some(100), Some(25), Some(50)]);
        assert_eq!(p.score, Some(58)); // Σ(ms·w) = 120 − 60 = 60 min over 180 → 50 + 50·60/360
        assert_eq!((p.productive_ms, p.distracting_ms, p.neutral_ms), (3_600_000, 3_600_000, 3_600_000));
        assert_eq!(p.prev_score, None);
    }

    #[test]
    fn demo_goals_have_history() {
        let tz = FixedOffset::east_opt(2 * 3600).unwrap();
        let now = tz.with_ymd_and_hms(2026, 12, 10, 18, 0, 0).unwrap().timestamp_millis();
        let mut c = crate::db::open_in_memory().unwrap();
        crate::db::demo::generate(&mut c, &tz, now, 120, crate::db::demo::DEMO_SEED).unwrap();
        let all = statuses(&c, &tz, now, None).unwrap();
        assert_eq!(all.len(), 5);
        assert!(all.iter().all(|g| g.tracked_days > 20 && g.history.len() == 14));
        assert!(all.iter().any(|g| g.best_streak >= 3), "{:?}", all.iter().map(|g| g.best_streak).collect::<Vec<_>>());
        let p = productivity(&c, &tz, &DayRange { from: "2026-12-04".into(), to: "2026-12-10".into() }, None).unwrap();
        assert!(p.score.is_some() && p.prev_score.is_some());
    }
}
