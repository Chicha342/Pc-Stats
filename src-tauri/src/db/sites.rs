//! Websites: ingest spans from the browser extension, aggregates, Sites screen.

use std::collections::HashMap;

use anyhow::Result;
use chrono::TimeZone;
use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};

use super::apps::{DayPoint, DayRange};
use crate::core::sites::{guess_category, normalize_domain, validate_span, VISIT_GAP_MS};
use crate::core::time;

#[derive(Debug, Clone, Deserialize)]
pub struct Span {
    pub domain: String,
    pub start: i64,
    pub end: i64,
}

/// Find or create a site; returns (id, ignored).
fn ensure_site(tx: &Transaction, domain: &str, now: i64) -> Result<(i64, bool)> {
    if let Some(r) = tx
        .query_row("SELECT id, ignored FROM sites WHERE domain = ?1", [domain], |r| Ok((r.get(0)?, r.get::<_, i64>(1)? != 0)))
        .optional()?
    {
        tx.execute("UPDATE sites SET last_seen = MAX(last_seen, ?2) WHERE id = ?1", params![r.0, now])?;
        return Ok(r);
    }
    tx.execute(
        "INSERT INTO sites (domain, category_id, first_seen, last_seen)
         VALUES (?1, (SELECT id FROM categories WHERE key = ?2), ?3, ?3)",
        params![domain, guess_category(domain), now],
    )?;
    Ok((tx.last_insert_rowid(), false))
}

fn add_to_daily<Tz: TimeZone>(tx: &Transaction, tz: &Tz, site_id: i64, start: i64, end: i64, new_visit: bool) -> Result<()> {
    let mut st = tx.prepare_cached(
        "INSERT INTO daily_site (day, site_id, ms, visits) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(day, site_id) DO UPDATE SET ms = ms + excluded.ms, visits = visits + excluded.visits",
    )?;
    for (i, (day, ms)) in time::split_by_day(tz, start, end).into_iter().enumerate() {
        st.execute(params![time::day_key(day), site_id, ms, (new_visit && i == 0) as i64])?;
    }
    Ok(())
}

/// Store spans reported by the extension. Re-sent or overlapping spans are
/// clipped against what is already stored, so retries never double-count.
/// Returns the number of spans that added time.
pub fn ingest<Tz: TimeZone>(conn: &mut Connection, tz: &Tz, browser: &str, spans: &[Span], now: i64) -> Result<usize> {
    let mut sorted: Vec<&Span> = spans.iter().collect();
    sorted.sort_by_key(|s| s.start);
    let browser: String = browser.chars().filter(|c| c.is_ascii_alphanumeric() || *c == ' ').take(32).collect();
    let tx = conn.transaction()?;
    let mut added = 0;
    for s in sorted {
        let (Some(domain), Some((mut start, end))) = (normalize_domain(&s.domain), validate_span(s.start, s.end, now)) else {
            continue;
        };
        let (site_id, ignored) = ensure_site(&tx, &domain, end)?;
        if ignored {
            continue;
        }
        // Latest stored session of this site that starts before this span ends.
        let last: Option<(i64, i64)> = tx
            .query_row(
                "SELECT id, end_ms FROM site_sessions WHERE site_id = ?1 AND start_ms <= ?2 ORDER BY start_ms DESC LIMIT 1",
                params![site_id, end],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        match last {
            Some((_, last_end)) if last_end >= end => continue, // already stored
            Some((id, last_end)) if start - last_end <= VISIT_GAP_MS => {
                start = start.max(last_end);
                tx.execute("UPDATE site_sessions SET end_ms = ?2 WHERE id = ?1", params![id, end])?;
                add_to_daily(&tx, tz, site_id, start, end, false)?;
            }
            _ => {
                tx.execute(
                    "INSERT INTO site_sessions (site_id, start_ms, end_ms, browser) VALUES (?1, ?2, ?3, ?4)",
                    params![site_id, start, end, browser],
                )?;
                add_to_daily(&tx, tz, site_id, start, end, true)?;
            }
        }
        added += 1;
    }
    tx.commit()?;
    Ok(added)
}

pub fn rebuild_aggregates<Tz: TimeZone>(conn: &mut Connection, tz: &Tz) -> Result<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM daily_site", [])?;
    {
        let mut st = tx.prepare("SELECT site_id, start_ms, end_ms FROM site_sessions")?;
        let rows: Vec<(i64, i64, i64)> = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<Result<_, _>>()?;
        for (id, s, e) in rows {
            add_to_daily(&tx, tz, id, s, e, true)?;
        }
    }
    tx.commit()?;
    Ok(())
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SiteRow {
    pub id: i64,
    pub domain: String,
    pub name: String,
    pub category: Option<String>,
    pub color: Option<String>,
    pub ms: i64,
    pub visits: i64,
    pub days_active: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SitesSummary {
    pub total_ms: i64,
    pub visits: i64,
    pub sites: Vec<SiteRow>,
    pub daily: Vec<DayPoint>,
    /// Time per category key.
    pub categories: Vec<(String, i64)>,
    /// Hour-of-day distribution (0..24), summed over the range.
    pub hours: Vec<i64>,
}

pub fn summary<Tz: TimeZone>(conn: &Connection, tz: &Tz, range: &DayRange) -> Result<SitesSummary> {
    let (from, to) = range.dates()?;
    let mut sites: Vec<SiteRow> = {
        let mut st = conn.prepare_cached(
            "SELECT s.id, s.domain, COALESCE(s.alias, s.domain), c.key, c.color,
                    SUM(d.ms), SUM(d.visits), COUNT(*)
             FROM daily_site d JOIN sites s ON s.id = d.site_id LEFT JOIN categories c ON c.id = s.category_id
             WHERE d.day BETWEEN ?1 AND ?2 AND s.ignored = 0
             GROUP BY s.id ORDER BY SUM(d.ms) DESC",
        )?;
        let rows = st.query_map(params![range.from, range.to], |r| {
            Ok(SiteRow {
                id: r.get(0)?,
                domain: r.get(1)?,
                name: r.get(2)?,
                category: r.get(3)?,
                color: r.get(4)?,
                ms: r.get(5)?,
                visits: r.get(6)?,
                days_active: r.get(7)?,
            })
        })?;
        rows.collect::<Result<_, _>>()?
    };
    sites.retain(|s| s.ms > 0);

    let mut by_day: HashMap<String, i64> = HashMap::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT d.day, SUM(d.ms) FROM daily_site d JOIN sites s ON s.id = d.site_id
             WHERE d.day BETWEEN ?1 AND ?2 AND s.ignored = 0 GROUP BY d.day",
        )?;
        for row in st.query_map(params![range.from, range.to], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
            let (d, ms) = row?;
            by_day.insert(d, ms);
        }
    }
    let daily = from
        .iter_days()
        .take_while(|d| *d <= to)
        .map(|d| {
            let k = time::day_key(d);
            DayPoint { ms: *by_day.get(&k).unwrap_or(&0), day: k }
        })
        .collect();

    let mut cats: HashMap<String, i64> = HashMap::new();
    for s in &sites {
        *cats.entry(s.category.clone().unwrap_or_else(|| "other".into())).or_default() += s.ms;
    }
    let mut categories: Vec<(String, i64)> = cats.into_iter().collect();
    categories.sort_by(|a, b| b.1.cmp(&a.1));

    // Hour distribution from raw sessions (clipped to the range).
    let (from_ms, _) = time::day_bounds(tz, from);
    let (_, to_ms) = time::day_bounds(tz, to);
    let mut hours = vec![0i64; 24];
    {
        let mut st = conn.prepare_cached(
            "SELECT ss.start_ms, ss.end_ms FROM site_sessions ss JOIN sites s ON s.id = ss.site_id
             WHERE ss.end_ms > ?1 AND ss.start_ms < ?2 AND s.ignored = 0",
        )?;
        for row in st.query_map(params![from_ms, to_ms], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
            let (s, e) = row?;
            for b in time::split_by_hour(tz, s.max(from_ms), e.min(to_ms)) {
                hours[b.hour as usize] += b.ms;
            }
        }
    }

    Ok(SitesSummary {
        total_ms: sites.iter().map(|s| s.ms).sum(),
        visits: sites.iter().map(|s| s.visits).sum(),
        sites,
        daily,
        categories,
        hours,
    })
}

/// Top site of one day (for the Overview card).
pub fn top_site(conn: &Connection, day: &str) -> Result<Option<(String, i64)>> {
    Ok(conn
        .query_row(
            "SELECT COALESCE(s.alias, s.domain), d.ms FROM daily_site d JOIN sites s ON s.id = d.site_id
             WHERE d.day = ?1 AND s.ignored = 0 ORDER BY d.ms DESC LIMIT 1",
            [day],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?)
}

pub fn set_ignored(conn: &Connection, id: i64, ignored: bool) -> Result<()> {
    conn.execute("UPDATE sites SET ignored = ?2 WHERE id = ?1", params![id, ignored])?;
    Ok(())
}

/// Distinct days with any site data (for "extension connected" hints).
pub fn has_any(conn: &Connection) -> Result<bool> {
    Ok(conn.query_row("SELECT EXISTS(SELECT 1 FROM site_sessions)", [], |r| r.get(0))?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    fn sp(d: &str, s: i64, e: i64) -> Span {
        Span { domain: d.into(), start: s, end: e }
    }

    #[test]
    fn ingest_merges_visits_and_ignores_resends() {
        let tz = FixedOffset::east_opt(3 * 3600).unwrap();
        let t0 = tz.with_ymd_and_hms(2026, 5, 4, 10, 0, 0).unwrap().timestamp_millis();
        let now = t0 + 3_600_000;
        let s = 1000;
        let mut c = crate::db::open_in_memory().unwrap();
        // two 30 s chunks of one visit, then a resend of the first, then a new visit later
        let batch = [sp("www.YouTube.com", t0, t0 + 30 * s), sp("youtube.com", t0 + 30 * s, t0 + 60 * s)];
        assert_eq!(ingest(&mut c, &tz, "Chrome", &batch, now).unwrap(), 2);
        assert_eq!(ingest(&mut c, &tz, "Chrome", &batch[..1], now).unwrap(), 0);
        ingest(&mut c, &tz, "Chrome", &[sp("youtube.com", t0 + 600 * s, t0 + 630 * s), sp("bad/host", t0, t0 + 9 * s)], now).unwrap();

        let (ms, visits): (i64, i64) =
            c.query_row("SELECT SUM(ms), SUM(visits) FROM daily_site", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!((ms, visits), (90 * s, 2));
        let n: i64 = c.query_row("SELECT COUNT(*) FROM sites", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);

        let r = DayRange { from: "2026-05-04".into(), to: "2026-05-04".into() };
        let sm = summary(&c, &tz, &r).unwrap();
        assert_eq!(sm.sites[0].domain, "youtube.com");
        assert_eq!(sm.sites[0].category.as_deref(), Some("media"));
        assert_eq!(sm.hours[10], 90 * s);
        assert_eq!(top_site(&c, "2026-05-04").unwrap(), Some(("youtube.com".into(), 90 * s)));

        // aggregates rebuild to the same totals
        rebuild_aggregates(&mut c, &tz).unwrap();
        let ms2: i64 = c.query_row("SELECT SUM(ms) FROM daily_site", [], |r| r.get(0)).unwrap();
        assert_eq!(ms2, ms);
    }

    #[test]
    fn ignored_sites_are_not_recorded() {
        let tz = FixedOffset::east_opt(0).unwrap();
        let mut c = crate::db::open_in_memory().unwrap();
        let now = 1_800_000_000_000;
        ingest(&mut c, &tz, "Edge", &[sp("vk.com", now - 20_000, now - 10_000)], now).unwrap();
        set_ignored(&c, 1, true).unwrap();
        assert_eq!(ingest(&mut c, &tz, "Edge", &[sp("vk.com", now - 9_000, now)], now).unwrap(), 0);
    }

    #[test]
    fn spans_across_midnight_split_by_day() {
        let tz = FixedOffset::east_opt(2 * 3600).unwrap();
        let mid = tz.with_ymd_and_hms(2026, 1, 2, 0, 0, 0).unwrap().timestamp_millis();
        let mut c = crate::db::open_in_memory().unwrap();
        ingest(&mut c, &tz, "Firefox", &[sp("github.com", mid - 60_000, mid + 30_000)], mid + 60_000).unwrap();
        let rows: Vec<(String, i64, i64)> = {
            let mut st = c.prepare("SELECT day, ms, visits FROM daily_site ORDER BY day").unwrap();
            st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap().map(|r| r.unwrap()).collect()
        };
        assert_eq!(rows, vec![("2026-01-01".into(), 60_000, 1), ("2026-01-02".into(), 30_000, 0)]);
    }
}
