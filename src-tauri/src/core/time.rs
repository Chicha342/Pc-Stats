//! Time helpers: splitting intervals into local-time hour buckets.
//!
//! Sessions are stored once (UTC ms) and split into (local day, local hour)
//! buckets only when aggregated, so a session 23:40–00:20 contributes
//! 20 min to each day. Works for any `TimeZone` (tests use `FixedOffset`,
//! the app uses `Local`, which also handles DST).

use chrono::{NaiveDate, TimeZone, Timelike};

pub const HOUR_MS: i64 = 3_600_000;
pub const DAY_MS: i64 = 24 * HOUR_MS;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Bucket {
    pub day: NaiveDate,
    pub hour: u8,
    pub ms: i64,
}

/// Local date of a UTC-ms instant.
pub fn local_day<Tz: TimeZone>(tz: &Tz, ts_ms: i64) -> NaiveDate {
    tz.timestamp_millis_opt(ts_ms).earliest().expect("valid ts").date_naive()
}

/// Format as 'YYYY-MM-DD' (the `day` column format).
pub fn day_key(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

/// Split [start, end) into local-hour buckets. Empty for end <= start.
pub fn split_by_hour<Tz: TimeZone>(tz: &Tz, start_ms: i64, end_ms: i64) -> Vec<Bucket> {
    let mut out: Vec<Bucket> = Vec::new();
    let mut cur = start_ms;
    while cur < end_ms {
        let local = tz.timestamp_millis_opt(cur).earliest().expect("valid ts").naive_local();
        let into_hour = (local.minute() as i64 * 60 + local.second() as i64) * 1000
            + (local.and_utc().timestamp_subsec_millis() as i64);
        let next = (cur + (HOUR_MS - into_hour)).min(end_ms);
        let b = Bucket { day: local.date(), hour: local.hour() as u8, ms: next - cur };
        // DST fall-back repeats an hour: merge into the same bucket.
        match out.last_mut() {
            Some(last) if last.day == b.day && last.hour == b.hour => last.ms += b.ms,
            _ => out.push(b),
        }
        cur = next;
    }
    out
}

/// Sum buckets per local day.
pub fn split_by_day<Tz: TimeZone>(tz: &Tz, start_ms: i64, end_ms: i64) -> Vec<(NaiveDate, i64)> {
    let mut out: Vec<(NaiveDate, i64)> = Vec::new();
    for b in split_by_hour(tz, start_ms, end_ms) {
        match out.last_mut() {
            Some((d, ms)) if *d == b.day => *ms += b.ms,
            _ => out.push((b.day, b.ms)),
        }
    }
    out
}

/// UTC-ms bounds [start, end) of a local calendar day.
pub fn day_bounds<Tz: TimeZone>(tz: &Tz, day: NaiveDate) -> (i64, i64) {
    let start = tz
        .from_local_datetime(&day.and_hms_opt(0, 0, 0).unwrap())
        .earliest()
        .expect("midnight exists")
        .timestamp_millis();
    let next = day.succ_opt().unwrap();
    let end = tz
        .from_local_datetime(&next.and_hms_opt(0, 0, 0).unwrap())
        .earliest()
        .expect("midnight exists")
        .timestamp_millis();
    (start, end)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    fn kyiv() -> FixedOffset {
        FixedOffset::east_opt(2 * 3600).unwrap()
    }
    fn ts(tz: &FixedOffset, y: i32, mo: u32, d: u32, h: u32, mi: u32) -> i64 {
        tz.with_ymd_and_hms(y, mo, d, h, mi, 0).unwrap().timestamp_millis()
    }
    fn date(y: i32, m: u32, d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, d).unwrap()
    }

    #[test]
    fn within_one_hour() {
        let tz = kyiv();
        let b = split_by_hour(&tz, ts(&tz, 2026, 3, 1, 10, 5), ts(&tz, 2026, 3, 1, 10, 50));
        assert_eq!(b, vec![Bucket { day: date(2026, 3, 1), hour: 10, ms: 45 * 60_000 }]);
    }

    #[test]
    fn crosses_midnight() {
        let tz = kyiv();
        let b = split_by_hour(&tz, ts(&tz, 2026, 3, 1, 23, 40), ts(&tz, 2026, 3, 2, 0, 20));
        assert_eq!(
            b,
            vec![
                Bucket { day: date(2026, 3, 1), hour: 23, ms: 20 * 60_000 },
                Bucket { day: date(2026, 3, 2), hour: 0, ms: 20 * 60_000 },
            ]
        );
        let d = split_by_day(&tz, ts(&tz, 2026, 3, 1, 23, 40), ts(&tz, 2026, 3, 2, 0, 20));
        assert_eq!(d, vec![(date(2026, 3, 1), 1_200_000), (date(2026, 3, 2), 1_200_000)]);
    }

    #[test]
    fn multi_hour_sums_exactly() {
        let tz = kyiv();
        let (s, e) = (ts(&tz, 2026, 3, 1, 8, 15), ts(&tz, 2026, 3, 1, 12, 45));
        let b = split_by_hour(&tz, s, e);
        assert_eq!(b.len(), 5);
        assert_eq!(b.iter().map(|x| x.ms).sum::<i64>(), e - s);
        assert_eq!(b[0].ms, 45 * 60_000);
        assert_eq!(b[4].ms, 45 * 60_000);
    }

    #[test]
    fn half_hour_offset_zone() {
        // India +05:30: local hour boundaries are not UTC hour boundaries.
        let tz = FixedOffset::east_opt(5 * 3600 + 1800).unwrap();
        let b = split_by_hour(&tz, ts(&tz, 2026, 3, 1, 9, 50), ts(&tz, 2026, 3, 1, 10, 10));
        assert_eq!(b.len(), 2);
        assert_eq!(b[0], Bucket { day: date(2026, 3, 1), hour: 9, ms: 600_000 });
    }

    #[test]
    fn empty_and_inverted() {
        let tz = kyiv();
        assert!(split_by_hour(&tz, 1000, 1000).is_empty());
        assert!(split_by_hour(&tz, 2000, 1000).is_empty());
    }

    #[test]
    fn day_bounds_are_24h() {
        let tz = kyiv();
        let (s, e) = day_bounds(&tz, date(2026, 3, 1));
        assert_eq!(e - s, DAY_MS);
        assert_eq!(local_day(&tz, s), date(2026, 3, 1));
        assert_eq!(local_day(&tz, e - 1), date(2026, 3, 1));
    }
}
