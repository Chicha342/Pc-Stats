//! Local HTTP endpoint for the browser extension.
//!
//! Listens on 127.0.0.1 only. Every request needs the per-install token
//! (`Authorization: Bearer …`). Requests from web pages are refused: the
//! Origin must be an extension origin (or absent), and the Host must be the
//! loopback address (blocks DNS-rebinding). Only domains and time spans are
//! accepted — never full URLs or page titles.

use std::io::Read;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::Duration;

use anyhow::Result;
use chrono::{Local, Utc};
use serde::{Deserialize, Serialize};
use tiny_http::{Header, Request, Response, Server};

use crate::db::{self, sites};
use crate::tracker::Shared;

pub const PORT: u16 = 47821;
const MAX_BODY: usize = 256 * 1024;

#[derive(Debug, PartialEq)]
pub enum Route {
    Preflight,
    Ping,
    Spans,
    /// Domains of tabs playing sound right now (for telling music from video).
    Audio,
}

/// Validate method, path, host, origin and token. `Err(status)` on refusal.
pub fn check(method: &str, path: &str, host: Option<&str>, origin: Option<&str>, auth: Option<&str>, token: &str) -> Result<Route, u16> {
    let host_ok = host.is_some_and(|h| h == format!("127.0.0.1:{PORT}") || h == format!("localhost:{PORT}"));
    if !host_ok {
        return Err(421);
    }
    let origin_ok = origin.is_none_or(|o| {
        o.starts_with("chrome-extension://") || o.starts_with("moz-extension://") || o.starts_with("extension://") || o == "null"
    });
    if !origin_ok {
        return Err(403);
    }
    if method == "OPTIONS" {
        return Ok(Route::Preflight);
    }
    let presented = auth.and_then(|a| a.strip_prefix("Bearer ")).unwrap_or("");
    if token.len() < 16 || !ct_eq(presented.as_bytes(), token.as_bytes()) {
        return Err(401);
    }
    match (method, path) {
        ("GET", "/v1/ping") => Ok(Route::Ping),
        ("POST", "/v1/spans") => Ok(Route::Spans),
        ("POST", "/v1/audio") => Ok(Route::Audio),
        _ => Err(404),
    }
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

pub fn new_token() -> String {
    let mut b = [0u8; 24];
    getrandom::fill(&mut b).expect("OS RNG unavailable");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

#[derive(Deserialize)]
struct AudioBody {
    domains: Vec<String>,
}

#[derive(Deserialize)]
struct SpansBody {
    browser: String,
    spans: Vec<sites::Span>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Reply {
    ok: bool,
    accepted: usize,
    paused: bool,
}

fn header<'a>(req: &'a Request, name: &'static str) -> Option<&'a str> {
    req.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.as_str())
}

fn respond(req: Request, status: u16, body: String, origin: Option<String>) {
    let mut r = Response::from_string(body).with_status_code(status);
    r.add_header(Header::from_bytes("Content-Type", "application/json").unwrap());
    if let Some(o) = origin {
        r.add_header(Header::from_bytes("Access-Control-Allow-Origin", o).unwrap());
        r.add_header(Header::from_bytes("Access-Control-Allow-Headers", "Authorization, Content-Type").unwrap());
        r.add_header(Header::from_bytes("Access-Control-Allow-Methods", "GET, POST, OPTIONS").unwrap());
        r.add_header(Header::from_bytes("Vary", "Origin").unwrap());
    }
    let _ = req.respond(r);
}

pub fn spawn(db_path: PathBuf, shared: Arc<Shared>, on_data: impl Fn() + Send + 'static) -> Result<JoinHandle<()>> {
    let server = match Server::http(("127.0.0.1", PORT)) {
        Ok(s) => s,
        Err(e) => {
            let msg = format!("port {PORT}: {e}");
            log::error!("extension bridge: {msg}");
            shared.ext.lock().unwrap().error = Some(msg);
            anyhow::bail!("bridge bind failed");
        }
    };
    let mut conn = db::open(&db_path)?;
    Ok(std::thread::Builder::new().name("bridge".into()).spawn(move || {
        while !shared.stop.load(Ordering::Relaxed) {
            let Ok(Some(mut req)) = server.recv_timeout(Duration::from_millis(500)) else { continue };
            let token = shared.settings.read().unwrap().extension_token.clone();
            let origin = header(&req, "Origin").map(String::from);
            let route = check(
                req.method().as_str(),
                req.url().split('?').next().unwrap_or(""),
                header(&req, "Host"),
                origin.as_deref(),
                header(&req, "Authorization"),
                &token,
            );
            let now = Utc::now().timestamp_millis();
            match route {
                Err(code) => respond(req, code, format!(r#"{{"ok":false,"status":{code}}}"#), origin),
                Ok(Route::Preflight) => respond(req, 204, String::new(), origin),
                Ok(Route::Ping) => {
                    let paused = shared.settings.read().unwrap().paused;
                    let body = format!(r#"{{"ok":true,"app":"pc-stats","version":"{}","paused":{paused}}}"#, env!("CARGO_PKG_VERSION"));
                    respond(req, 200, body, origin)
                }
                Ok(Route::Audio) => {
                    let mut buf = Vec::new();
                    let read = req.as_reader().take(16 * 1024 + 1).read_to_end(&mut buf);
                    match serde_json::from_slice::<AudioBody>(&buf) {
                        Ok(body) if read.is_ok() && buf.len() <= 16 * 1024 => {
                            if body.domains.iter().take(50).any(|d| crate::core::music::is_music_site(d)) {
                                shared.music_site_at.store(now, Ordering::Relaxed);
                            } else {
                                shared.music_site_at.store(0, Ordering::Relaxed);
                            }
                            shared.ext.lock().unwrap().last_seen = now;
                            respond(req, 200, r#"{"ok":true}"#.into(), origin)
                        }
                        _ => respond(req, 400, r#"{"ok":false}"#.into(), origin),
                    }
                }
                Ok(Route::Spans) => {
                    let mut buf = Vec::new();
                    let read = req.as_reader().take(MAX_BODY as u64 + 1).read_to_end(&mut buf);
                    if read.is_err() || buf.len() > MAX_BODY {
                        respond(req, 413, r#"{"ok":false}"#.into(), origin);
                        continue;
                    }
                    let Ok(body) = serde_json::from_slice::<SpansBody>(&buf) else {
                        respond(req, 400, r#"{"ok":false}"#.into(), origin);
                        continue;
                    };
                    {
                        let mut ext = shared.ext.lock().unwrap();
                        ext.last_seen = now;
                        ext.browser = body.browser.chars().take(32).collect();
                    }
                    let paused = shared.settings.read().unwrap().paused;
                    let accepted = if paused || body.spans.len() > 2000 {
                        0
                    } else {
                        match sites::ingest(&mut conn, &Local, &body.browser, &body.spans, now) {
                            Ok(n) => n,
                            Err(e) => {
                                log::error!("site ingest failed: {e:#}");
                                respond(req, 500, r#"{"ok":false}"#.into(), origin);
                                continue;
                            }
                        }
                    };
                    let reply = serde_json::to_string(&Reply { ok: true, accepted, paused }).unwrap();
                    respond(req, 200, reply, origin);
                    if accepted > 0 {
                        on_data();
                    }
                }
            }
        }
    })?)
}

#[cfg(test)]
mod tests {
    use super::*;
    const T: &str = "0123456789abcdef0123456789abcdef";
    const H: Option<&str> = Some("127.0.0.1:47821");

    #[test]
    fn accepts_extension_with_token() {
        let auth = format!("Bearer {T}");
        assert_eq!(check("POST", "/v1/spans", H, Some("chrome-extension://abc"), Some(&auth), T), Ok(Route::Spans));
        assert_eq!(check("GET", "/v1/ping", H, Some("moz-extension://x"), Some(&auth), T), Ok(Route::Ping));
        assert_eq!(check("GET", "/v1/ping", H, None, Some(&auth), T), Ok(Route::Ping));
        assert_eq!(check("OPTIONS", "/v1/spans", H, Some("chrome-extension://abc"), None, T), Ok(Route::Preflight));
    }

    #[test]
    fn refuses_web_pages_bad_tokens_and_rebinding() {
        let auth = format!("Bearer {T}");
        assert_eq!(check("POST", "/v1/spans", H, Some("https://evil.com"), Some(&auth), T), Err(403));
        assert_eq!(check("POST", "/v1/spans", Some("evil.com:47821"), None, Some(&auth), T), Err(421));
        assert_eq!(check("POST", "/v1/spans", H, None, Some("Bearer nope"), T), Err(401));
        assert_eq!(check("POST", "/v1/spans", H, None, None, T), Err(401));
        // an empty / short configured token never matches
        assert_eq!(check("GET", "/v1/ping", H, None, Some("Bearer "), ""), Err(401));
        assert_eq!(check("GET", "/v1/other", H, None, Some(&auth), T), Err(404));
    }

    #[test]
    fn tokens_are_random_hex() {
        let (a, b) = (new_token(), new_token());
        assert_eq!(a.len(), 48);
        assert_ne!(a, b);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
    }
}
