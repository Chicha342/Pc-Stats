//! Website rules: domain normalization, span validation, category guess.

/// Longest span the extension may report in one piece (it flushes every 30 s).
pub const MAX_SPAN_MS: i64 = 10 * 60_000;
/// Spans of the same site closer than this are one visit.
pub const VISIT_GAP_MS: i64 = 60_000;
/// Reject data older than this (a queue that sat in a closed browser for weeks).
pub const MAX_AGE_MS: i64 = 14 * 86_400_000;

/// Lower-case host without `www.`; `None` for anything that isn't a plain host name.
pub fn normalize_domain(input: &str) -> Option<String> {
    let mut d = input.trim().trim_end_matches('.').to_ascii_lowercase();
    if let Some(rest) = d.strip_prefix("www.") {
        d = rest.to_string();
    }
    let ok_chars = d.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == ':' || c == '[' || c == ']');
    let ok_labels = d.split('.').all(|l| !l.is_empty() && l.len() <= 63 && !l.starts_with('-') && !l.ends_with('-'));
    (!d.is_empty() && d.len() <= 253 && ok_chars && (ok_labels || d.starts_with('['))).then_some(d)
}

/// Clamp a reported span to sane bounds. Returns `None` if nothing is left.
pub fn validate_span(start: i64, end: i64, now: i64) -> Option<(i64, i64)> {
    let end = end.min(now + 5_000);
    let start = start.max(now - MAX_AGE_MS).max(end - MAX_SPAN_MS);
    (end - start >= 1_000).then_some((start, end))
}

/// Registrable-ish suffix match: `m.youtube.com` matches `youtube.com`.
fn matches(domain: &str, base: &str) -> bool {
    domain == base || domain.ends_with(&format!(".{base}"))
}

pub fn guess_category(domain: &str) -> &'static str {
    const RULES: &[(&str, &[&str])] = &[
        (
            "work",
            &[
                "github.com", "gitlab.com", "bitbucket.org", "stackoverflow.com", "stackexchange.com", "atlassian.net",
                "notion.so", "figma.com", "linear.app", "trello.com", "slack.com", "docs.google.com", "drive.google.com",
                "mail.google.com", "outlook.office.com", "outlook.live.com", "office.com", "claude.ai", "chatgpt.com",
                "openai.com", "anthropic.com", "vercel.com", "npmjs.com", "crates.io", "docs.rs", "rust-lang.org",
                "developer.mozilla.org", "learn.microsoft.com", "habr.com", "localhost", "127.0.0.1", "unity.com",
            ],
        ),
        (
            "study",
            &[
                "wikipedia.org", "coursera.org", "udemy.com", "khanacademy.org", "stepik.org", "duolingo.com",
                "edx.org", "skillbox.ru", "practicum.yandex.ru", "brilliant.org", "w3schools.com", "leetcode.com",
                "codewars.com", "classroom.google.com", "moodle.org", "quizlet.com",
            ],
        ),
        (
            "social",
            &[
                "vk.com", "instagram.com", "facebook.com", "x.com", "twitter.com", "reddit.com", "tiktok.com",
                "discord.com", "web.telegram.org", "ok.ru", "linkedin.com", "pinterest.com", "threads.net",
                "bsky.app", "dtf.ru", "pikabu.ru", "web.whatsapp.com",
            ],
        ),
        (
            "media",
            &[
                "youtube.com", "youtu.be", "twitch.tv", "netflix.com", "kinopoisk.ru", "music.yandex.ru",
                "open.spotify.com", "soundcloud.com", "rutube.ru", "vimeo.com", "primevideo.com", "disneyplus.com",
                "ivi.ru", "okko.tv", "anilibria.tv", "kick.com", "music.youtube.com",
            ],
        ),
        (
            "games",
            &["store.steampowered.com", "steamcommunity.com", "epicgames.com", "chess.com", "lichess.org", "roblox.com", "itch.io", "poki.com"],
        ),
    ];
    // Most specific rule wins (music.youtube.com before youtube.com).
    let mut best: Option<(&str, usize)> = None;
    for (cat, bases) in RULES {
        for b in *bases {
            if matches(domain, b) && best.is_none_or(|(_, len)| b.len() > len) {
                best = Some((cat, b.len()));
            }
        }
    }
    best.map(|(c, _)| c).unwrap_or("other")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_domains() {
        assert_eq!(normalize_domain("WWW.YouTube.com."), Some("youtube.com".into()));
        assert_eq!(normalize_domain("localhost:5173"), Some("localhost:5173".into()));
        assert_eq!(normalize_domain("ru.wikipedia.org"), Some("ru.wikipedia.org".into()));
        assert_eq!(normalize_domain("xn--d1acpjx3f.xn--p1ai"), Some("xn--d1acpjx3f.xn--p1ai".into()));
        assert_eq!(normalize_domain(""), None);
        assert_eq!(normalize_domain("evil.com/<script>"), None);
        assert_eq!(normalize_domain("a..b"), None);
        assert_eq!(normalize_domain(&"a".repeat(300)), None);
    }

    #[test]
    fn spans_are_clamped() {
        let now = 1_000_000_000;
        assert_eq!(validate_span(now - 30_000, now, now), Some((now - 30_000, now)));
        // too long -> cut to the last MAX_SPAN_MS
        assert_eq!(validate_span(now - 3_600_000, now, now), Some((now - MAX_SPAN_MS, now)));
        // in the future -> clamped to now + 5 s
        assert_eq!(validate_span(now, now + 60_000, now), Some((now, now + 5_000)));
        // reversed / too short / too old
        assert_eq!(validate_span(now, now - 10, now), None);
        assert_eq!(validate_span(now - 500, now, now), None);
        assert_eq!(validate_span(now - MAX_AGE_MS - 60_000, now - MAX_AGE_MS - 1_000, now), None);
    }

    #[test]
    fn categories_by_most_specific_rule() {
        assert_eq!(guess_category("m.youtube.com"), "media");
        assert_eq!(guess_category("music.youtube.com"), "media");
        assert_eq!(guess_category("docs.google.com"), "work");
        assert_eq!(guess_category("ru.wikipedia.org"), "study");
        assert_eq!(guess_category("notyoutube.com"), "other");
        assert_eq!(guess_category("vk.com"), "social");
    }
}
