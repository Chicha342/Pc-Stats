//! Music: tracks, counted plays, daily aggregates, Music screen queries.

use std::collections::HashMap;

use anyhow::Result;
use chrono::TimeZone;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

use super::apps::{DayPoint, DayRange};
use crate::core::music::{MusicEvent, TrackKey};
use crate::core::time;

/// What is playing right now (shared with the UI).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NowPlaying {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source: String,
    pub playing: bool,
    pub listened_ms: i64,
    /// Set once the play has been counted (≥ 30 s).
    pub track_id: Option<i64>,
}

pub fn ensure_track(conn: &Connection, key: &TrackKey, duration_ms: Option<i64>, now: i64) -> Result<i64> {
    conn.execute(
        "INSERT INTO tracks (title, artist, album, duration_ms, first_seen) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(title, artist, album) DO UPDATE SET duration_ms = COALESCE(tracks.duration_ms, excluded.duration_ms)",
        params![key.title, key.artist, key.album, duration_ms, now],
    )?;
    Ok(conn.query_row(
        "SELECT id FROM tracks WHERE title = ?1 AND artist = ?2 AND album = ?3",
        params![key.title, key.artist, key.album],
        |r| r.get(0),
    )?)
}

fn add_daily<Tz: TimeZone>(conn: &Connection, tz: &Tz, track_id: i64, at: i64, ms: i64, plays: i64) -> Result<()> {
    conn.execute(
        "INSERT INTO daily_music (day, track_id, ms, plays) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(day, track_id) DO UPDATE SET ms = ms + excluded.ms, plays = plays + excluded.plays",
        params![time::day_key(time::local_day(tz, at)), track_id, ms, plays],
    )?;
    Ok(())
}

/// Applies listener events to the database; remembers the open play.
#[derive(Default)]
pub struct Writer {
    /// (play_id, track_id) of the counted play in progress.
    pub play: Option<(i64, i64)>,
}

impl Writer {
    pub fn apply<Tz: TimeZone>(&mut self, conn: &mut Connection, tz: &Tz, ev: &MusicEvent) -> Result<()> {
        let tx = conn.transaction()?;
        match ev {
            MusicEvent::Count { key, source, duration_ms, start, listened_ms, at } => {
                let track = ensure_track(&tx, key, *duration_ms, *at)?;
                tx.execute(
                    "INSERT INTO plays (track_id, source, start_ms, end_ms, listened_ms) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![track, source, start, at, listened_ms],
                )?;
                self.play = Some((tx.last_insert_rowid(), track));
                add_daily(&tx, tz, track, *at, *listened_ms, 1)?;
            }
            MusicEvent::Progress { delta_ms, at } => {
                if let Some((play, track)) = self.play {
                    tx.execute(
                        "UPDATE plays SET end_ms = ?2, listened_ms = listened_ms + ?3 WHERE id = ?1",
                        params![play, at, delta_ms],
                    )?;
                    add_daily(&tx, tz, track, *at, *delta_ms, 0)?;
                }
            }
        }
        tx.commit()?;
        Ok(())
    }
}

pub fn rebuild_aggregates<Tz: TimeZone>(conn: &mut Connection, tz: &Tz) -> Result<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM daily_music", [])?;
    {
        let mut st = tx.prepare("SELECT track_id, start_ms, end_ms, listened_ms FROM plays")?;
        let rows: Vec<(i64, i64, i64, i64)> =
            st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect::<Result<_, _>>()?;
        for (track, s, e, listened) in rows {
            // Spread listened time over the play's wall-clock span, day by day.
            let span = (e - s).max(1);
            let parts = time::split_by_day(tz, s, e.max(s + 1));
            for (i, (day, ms)) in parts.iter().enumerate() {
                tx.execute(
                    "INSERT INTO daily_music (day, track_id, ms, plays) VALUES (?1, ?2, ?3, ?4)
                     ON CONFLICT(day, track_id) DO UPDATE SET ms = ms + excluded.ms, plays = plays + excluded.plays",
                    params![time::day_key(*day), track, listened * ms / span, (i == 0) as i64],
                )?;
            }
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn tracks_missing_cover(conn: &Connection, limit: i64) -> Result<Vec<TrackKey>> {
    let mut st = conn.prepare_cached("SELECT title, artist, album FROM tracks WHERE cover_checked = 0 LIMIT ?1")?;
    let rows = st.query_map([limit], |r| Ok(TrackKey { title: r.get(0)?, artist: r.get(1)?, album: r.get(2)? }))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn set_cover(conn: &Connection, key: &TrackKey, cover: Option<(&[u8], &str)>) -> Result<()> {
    conn.execute(
        "UPDATE tracks SET cover = ?4, cover_mime = ?5, cover_checked = 1 WHERE title = ?1 AND artist = ?2 AND album = ?3",
        params![key.title, key.artist, key.album, cover.map(|c| c.0), cover.map(|c| c.1)],
    )?;
    Ok(())
}

pub fn cover(conn: &Connection, id: i64) -> Result<Option<(Vec<u8>, String)>> {
    Ok(conn
        .query_row("SELECT cover, cover_mime FROM tracks WHERE id = ?1 AND cover IS NOT NULL", [id], |r| {
            Ok((r.get(0)?, r.get::<_, Option<String>>(1)?.unwrap_or_else(|| "image/jpeg".into())))
        })
        .optional()?)
}

pub fn track_id(conn: &Connection, key: &TrackKey) -> Result<Option<i64>> {
    Ok(conn
        .query_row(
            "SELECT id FROM tracks WHERE title = ?1 AND artist = ?2 AND album = ?3",
            params![key.title, key.artist, key.album],
            |r| r.get(0),
        )
        .optional()?)
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TrackRow {
    pub id: i64,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub has_cover: bool,
    pub ms: i64,
    pub plays: i64,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ArtistRow {
    pub name: String,
    pub ms: i64,
    pub plays: i64,
    pub tracks: i64,
    /// A track with a cover to show for the artist.
    pub cover_track_id: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicSummary {
    pub total_ms: i64,
    pub plays: i64,
    pub track_count: i64,
    pub artist_count: i64,
    pub tracks: Vec<TrackRow>,
    pub artists: Vec<ArtistRow>,
    /// (player name, listened ms)
    pub sources: Vec<(String, i64)>,
    pub daily: Vec<DayPoint>,
    pub now_playing: Option<NowPlaying>,
}

pub fn summary(conn: &Connection, range: &DayRange, now_playing: Option<NowPlaying>) -> Result<MusicSummary> {
    let (from, to) = range.dates()?;
    let all: Vec<TrackRow> = {
        let mut st = conn.prepare_cached(
            "SELECT t.id, t.title, t.artist, t.album, t.cover IS NOT NULL, SUM(d.ms), SUM(d.plays)
             FROM daily_music d JOIN tracks t ON t.id = d.track_id
             WHERE d.day BETWEEN ?1 AND ?2
             GROUP BY t.id ORDER BY SUM(d.plays) DESC, SUM(d.ms) DESC",
        )?;
        let rows = st.query_map(params![range.from, range.to], |r| {
            Ok(TrackRow {
                id: r.get(0)?,
                title: r.get(1)?,
                artist: r.get(2)?,
                album: r.get(3)?,
                has_cover: r.get(4)?,
                ms: r.get(5)?,
                plays: r.get(6)?,
            })
        })?;
        rows.collect::<Result<_, _>>()?
    };

    let mut artists: HashMap<String, ArtistRow> = HashMap::new();
    for t in &all {
        let name = if t.artist.is_empty() { String::new() } else { t.artist.clone() };
        let a = artists.entry(name.clone()).or_insert(ArtistRow { name, ms: 0, plays: 0, tracks: 0, cover_track_id: None });
        a.ms += t.ms;
        a.plays += t.plays;
        a.tracks += 1;
        if a.cover_track_id.is_none() && t.has_cover {
            a.cover_track_id = Some(t.id);
        }
    }
    let mut artists: Vec<ArtistRow> = artists.into_values().filter(|a| !a.name.is_empty()).collect();
    artists.sort_by(|a, b| b.plays.cmp(&a.plays).then(b.ms.cmp(&a.ms)));
    let artist_count = artists.len() as i64;
    artists.truncate(24);

    let mut by_day: HashMap<String, i64> = HashMap::new();
    {
        let mut st = conn.prepare_cached("SELECT day, SUM(ms) FROM daily_music WHERE day BETWEEN ?1 AND ?2 GROUP BY day")?;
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

    // Players: from plays starting in the range (local day bounds via day keys of daily data).
    let mut sources: Vec<(String, i64)> = {
        let mut st = conn.prepare_cached(
            "SELECT p.source, SUM(p.listened_ms) FROM plays p
             WHERE p.start_ms >= ?1 AND p.start_ms < ?2 GROUP BY p.source ORDER BY 2 DESC",
        )?;
        let (f, _) = time::day_bounds(&chrono::Local, from);
        let (_, t) = time::day_bounds(&chrono::Local, to);
        let rows = st.query_map(params![f, t], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
        rows.collect::<Result<_, _>>()?
    };
    for s in &mut sources {
        s.0 = crate::core::music::source_name(&s.0);
    }

    let mut tracks = all.clone();
    tracks.truncate(50);
    Ok(MusicSummary {
        total_ms: all.iter().map(|t| t.ms).sum(),
        plays: all.iter().map(|t| t.plays).sum(),
        track_count: all.len() as i64,
        artist_count,
        tracks,
        artists,
        sources,
        daily,
        now_playing,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlbumRow {
    pub name: String,
    pub ms: i64,
    pub plays: i64,
    pub tracks: i64,
    pub cover_track_id: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistDetail {
    pub name: String,
    pub total_ms: i64,
    pub plays: i64,
    pub track_count: i64,
    /// Share of all music listened in the range (0..1).
    pub share: f64,
    /// Place among artists in the range (1 = most played), None when not played in it.
    pub rank: Option<i64>,
    pub cover_track_id: Option<i64>,
    /// Every track of the artist played in the range, most played first.
    pub tracks: Vec<TrackRow>,
    pub albums: Vec<AlbumRow>,
    pub daily: Vec<DayPoint>,
    /// Listened ms by local hour of day.
    pub hourly: Vec<i64>,
    /// First and last time any track of the artist was played (all time).
    pub first_played: Option<i64>,
    pub last_played: Option<i64>,
    pub all_time_ms: i64,
    pub all_time_plays: i64,
}

/// Statistics of one artist (exact artist string, as in the summary's artist list).
pub fn artist<Tz: TimeZone>(conn: &Connection, tz: &Tz, range: &DayRange, name: &str) -> Result<ArtistDetail> {
    let (from, to) = range.dates()?;
    let s = summary(conn, range, None)?;
    let tracks: Vec<TrackRow> = {
        let mut st = conn.prepare_cached(
            "SELECT t.id, t.title, t.artist, t.album, t.cover IS NOT NULL, SUM(d.ms), SUM(d.plays)
             FROM daily_music d JOIN tracks t ON t.id = d.track_id
             WHERE d.day BETWEEN ?1 AND ?2 AND t.artist = ?3
             GROUP BY t.id ORDER BY SUM(d.plays) DESC, SUM(d.ms) DESC",
        )?;
        let rows = st.query_map(params![range.from, range.to, name], |r| {
            Ok(TrackRow { id: r.get(0)?, title: r.get(1)?, artist: r.get(2)?, album: r.get(3)?, has_cover: r.get(4)?, ms: r.get(5)?, plays: r.get(6)? })
        })?;
        rows.collect::<Result<_, _>>()?
    };
    let total_ms: i64 = tracks.iter().map(|t| t.ms).sum();

    let mut albums: Vec<AlbumRow> = Vec::new();
    for t in tracks.iter().filter(|t| !t.album.is_empty()) {
        match albums.iter_mut().find(|a| a.name == t.album) {
            Some(a) => {
                a.ms += t.ms;
                a.plays += t.plays;
                a.tracks += 1;
                if a.cover_track_id.is_none() && t.has_cover {
                    a.cover_track_id = Some(t.id);
                }
            }
            None => albums.push(AlbumRow { name: t.album.clone(), ms: t.ms, plays: t.plays, tracks: 1, cover_track_id: t.has_cover.then_some(t.id) }),
        }
    }
    albums.sort_by(|a, b| b.ms.cmp(&a.ms));

    let mut by_day: HashMap<String, i64> = HashMap::new();
    {
        let mut st = conn.prepare_cached(
            "SELECT d.day, SUM(d.ms) FROM daily_music d JOIN tracks t ON t.id = d.track_id
             WHERE d.day BETWEEN ?1 AND ?2 AND t.artist = ?3 GROUP BY d.day",
        )?;
        for row in st.query_map(params![range.from, range.to, name], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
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

    let mut hourly = vec![0i64; 24];
    {
        let (f, _) = time::day_bounds(tz, from);
        let (_, t) = time::day_bounds(tz, to);
        let mut st = conn.prepare_cached(
            "SELECT p.start_ms, p.listened_ms FROM plays p JOIN tracks t ON t.id = p.track_id
             WHERE t.artist = ?1 AND p.start_ms >= ?2 AND p.start_ms < ?3",
        )?;
        for row in st.query_map(params![name, f, t], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))? {
            let (start, ms) = row?;
            if let Some(dt) = tz.timestamp_millis_opt(start).single() {
                use chrono::Timelike;
                hourly[dt.hour() as usize] += ms;
            }
        }
    }

    let (first_played, last_played, all_time_ms, all_time_plays) = conn.query_row(
        "SELECT MIN(p.start_ms), MAX(p.end_ms), COALESCE(SUM(p.listened_ms), 0), COUNT(*)
         FROM plays p JOIN tracks t ON t.id = p.track_id WHERE t.artist = ?1",
        [name],
        |r| Ok((r.get::<_, Option<i64>>(0)?, r.get::<_, Option<i64>>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?)),
    )?;
    let cover_track_id = tracks.iter().find(|t| t.has_cover).map(|t| t.id).or_else(|| {
        conn.query_row("SELECT id FROM tracks WHERE artist = ?1 AND cover IS NOT NULL LIMIT 1", [name], |r| r.get(0))
            .optional()
            .ok()
            .flatten()
    });
    // Rank among all artists of the range (the summary's list is cut to 24, so recount).
    let rank = if tracks.is_empty() {
        None
    } else {
        let plays: i64 = tracks.iter().map(|t| t.plays).sum();
        let above: i64 = conn.query_row(
            "SELECT COUNT(*) FROM (SELECT t.artist, SUM(d.plays) p, SUM(d.ms) m FROM daily_music d JOIN tracks t ON t.id = d.track_id
             WHERE d.day BETWEEN ?1 AND ?2 AND t.artist <> '' GROUP BY t.artist)
             WHERE p > ?3 OR (p = ?3 AND m > ?4)",
            params![range.from, range.to, plays, total_ms],
            |r| r.get(0),
        )?;
        Some(above + 1)
    };

    Ok(ArtistDetail {
        name: name.to_string(),
        total_ms,
        plays: tracks.iter().map(|t| t.plays).sum(),
        track_count: tracks.len() as i64,
        share: if s.total_ms > 0 { total_ms as f64 / s.total_ms as f64 } else { 0.0 },
        rank,
        cover_track_id,
        tracks,
        albums,
        daily,
        hourly,
        first_played,
        last_played,
        all_time_ms,
        all_time_plays,
    })
}

/// Most played track of a day (Overview card).
pub fn top_track(conn: &Connection, day: &str) -> Result<Option<TrackRow>> {
    Ok(conn
        .query_row(
            "SELECT t.id, t.title, t.artist, t.album, t.cover IS NOT NULL, d.ms, d.plays
             FROM daily_music d JOIN tracks t ON t.id = d.track_id WHERE d.day = ?1
             ORDER BY d.plays DESC, d.ms DESC LIMIT 1",
            [day],
            |r| {
                Ok(TrackRow {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    artist: r.get(2)?,
                    album: r.get(3)?,
                    has_cover: r.get(4)?,
                    ms: r.get(5)?,
                    plays: r.get(6)?,
                })
            },
        )
        .optional()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::music::{Listener, Observed};
    use chrono::FixedOffset;

    #[test]
    fn listener_events_become_plays_and_aggregates() {
        let tz = FixedOffset::east_opt(0).unwrap();
        let t0 = tz.with_ymd_and_hms(2026, 7, 1, 12, 0, 0).unwrap().timestamp_millis();
        let mut c = crate::db::open_in_memory().unwrap();
        let mut l = Listener::new();
        let mut w = Writer::default();
        let song = |t: &str, a: &str| {
            Some(Observed {
                key: TrackKey { title: t.into(), artist: a.into(), album: "LP".into() },
                source: "Spotify.exe".into(),
                playing: true,
                duration_ms: Some(180_000),
            })
        };
        let mut t = t0;
        for (o, secs) in [(song("One", "Alpha"), 100), (song("Two", "Alpha"), 20), (song("Three", "Beta"), 60), (song("One", "Alpha"), 40)] {
            for _ in 0..secs / 2 {
                for ev in l.feed(t, o.clone()) {
                    w.apply(&mut c, &tz, &ev).unwrap();
                }
                t += 2_000;
            }
        }
        for ev in l.stop(t) {
            w.apply(&mut c, &tz, &ev).unwrap();
        }
        let r = DayRange { from: "2026-07-01".into(), to: "2026-07-01".into() };
        let s = summary(&c, &r, None).unwrap();
        assert_eq!(s.plays, 3, "Two (20 s) must not count");
        assert_eq!(s.total_ms, 200_000);
        assert_eq!(s.tracks[0].title, "One");
        assert_eq!(s.tracks[0].plays, 2);
        assert_eq!(s.artists[0].name, "Alpha");
        assert_eq!(s.artist_count, 2);
        assert_eq!(s.sources, vec![("Spotify".into(), 200_000)]);
        assert_eq!(top_track(&c, "2026-07-01").unwrap().unwrap().title, "One");

        let a = artist(&c, &tz, &r, "Alpha").unwrap();
        assert_eq!((a.plays, a.track_count, a.total_ms, a.rank), (2, 1, 140_000, Some(1)));
        assert_eq!(a.tracks[0].title, "One");
        assert_eq!(a.albums[0].name, "LP");
        assert_eq!(a.hourly[12], 140_000);
        assert!((a.share - 0.7).abs() < 1e-9);
        let b = artist(&c, &tz, &r, "Beta").unwrap();
        assert_eq!(b.rank, Some(2));
        assert_eq!(artist(&c, &tz, &r, "Nobody").unwrap().rank, None);

        rebuild_aggregates(&mut c, &tz).unwrap();
        let s2 = summary(&c, &r, None).unwrap();
        assert_eq!((s2.plays, s2.total_ms), (3, 200_000));
    }
}
