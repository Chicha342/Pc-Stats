//! One line of `mediaremote-adapter stream` (macOS "now playing").

use base64::Engine;

#[derive(Debug, Clone, PartialEq)]
pub struct Track {
    /// Bundle id of the player (the parent app for helper processes).
    pub source: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub playing: bool,
    pub duration_ms: Option<i64>,
    pub artwork: Option<(Vec<u8>, String)>,
}

const MAX_ARTWORK: usize = 1_500_000;

/// `None`: not a data line. `Some(None)`: nothing to count is playing.
pub fn parse_line(line: &str) -> Option<Option<Track>> {
    let v: serde_json::Value = serde_json::from_str(line.trim()).ok()?;
    if v["type"] != "data" || !v["payload"].is_object() {
        return None;
    }
    Some(track(&v["payload"]))
}

fn track(p: &serde_json::Value) -> Option<Track> {
    let text = |k: &str| p[k].as_str().unwrap_or("").trim().to_string();
    let title = text("title");
    let source = Some(text("parentApplicationBundleIdentifier")).filter(|s| !s.is_empty()).unwrap_or_else(|| text("bundleIdentifier"));
    if title.is_empty() || source.is_empty() || text("mediaType").contains("Video") {
        return None;
    }
    let artwork = p["artworkData"]
        .as_str()
        .and_then(|d| base64::engine::general_purpose::STANDARD.decode(d).ok())
        .filter(|b| !b.is_empty() && b.len() <= MAX_ARTWORK)
        .map(|b| (b, Some(text("artworkMimeType")).filter(|m| m.starts_with("image/")).unwrap_or_else(|| "image/jpeg".into())));
    Some(Track {
        source,
        title,
        artist: text("artist"),
        album: text("album"),
        playing: p["playing"].as_bool().unwrap_or(false),
        duration_ms: p["duration"].as_f64().map(|s| (s * 1000.0) as i64).filter(|ms| *ms > 0),
        artwork,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(payload: &str) -> String {
        format!(r#"{{"type":"data","diff":false,"payload":{payload}}}"#)
    }

    #[test]
    fn reads_a_track_with_its_cover() {
        let t = parse_line(&line(r#"{"bundleIdentifier":"com.spotify.client","playing":true,"title":" Song ","artist":"A","album":"B","duration":201.5,"artworkData":"iVBORw==","artworkMimeType":"image/png"}"#));
        let t = t.unwrap().unwrap();
        assert_eq!((t.source.as_str(), t.title.as_str(), t.artist.as_str(), t.album.as_str()), ("com.spotify.client", "Song", "A", "B"));
        assert!(t.playing);
        assert_eq!(t.duration_ms, Some(201_500));
        assert_eq!(t.artwork, Some((vec![0x89, 0x50, 0x4e, 0x47], "image/png".to_string())));
    }

    #[test]
    fn helper_processes_report_their_parent_app() {
        let t = parse_line(&line(r#"{"bundleIdentifier":"com.apple.WebKit.GPU","parentApplicationBundleIdentifier":"com.apple.Safari","playing":false,"title":"x"}"#));
        assert_eq!(t.unwrap().unwrap().source, "com.apple.Safari");
    }

    #[test]
    fn nothing_video_and_garbage() {
        assert_eq!(parse_line(&line("{}")), Some(None));
        assert_eq!(parse_line(&line(r#"{"bundleIdentifier":"a","playing":true,"title":"  "}"#)), Some(None));
        assert_eq!(parse_line(&line(r#"{"bundleIdentifier":"a","playing":true,"title":"t","mediaType":"MRMediaRemoteMediaTypeVideo"}"#)), Some(None));
        assert_eq!(parse_line("not json"), None);
        assert_eq!(parse_line(r#"{"type":"error"}"#), None);
        // A damaged cover does not lose the track.
        let t = parse_line(&line(r#"{"bundleIdentifier":"a","playing":true,"title":"t","artworkData":"%%%"}"#));
        assert_eq!(t.unwrap().unwrap().artwork, None);
    }
}
