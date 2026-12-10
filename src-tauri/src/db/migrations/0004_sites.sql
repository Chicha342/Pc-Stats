-- Websites reported by the browser extension (domain only, never full URLs).
CREATE TABLE sites (
    id          INTEGER PRIMARY KEY,
    domain      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    alias       TEXT,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    ignored     INTEGER NOT NULL DEFAULT 0,
    first_seen  INTEGER NOT NULL,
    last_seen   INTEGER NOT NULL
);

CREATE TABLE site_sessions (
    id       INTEGER PRIMARY KEY,
    site_id  INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    start_ms INTEGER NOT NULL,
    end_ms   INTEGER NOT NULL,
    browser  TEXT,
    CHECK (end_ms >= start_ms)
);
CREATE INDEX site_sessions_site_start ON site_sessions (site_id, start_ms);
CREATE INDEX site_sessions_start ON site_sessions (start_ms);

CREATE TABLE daily_site (
    day     TEXT    NOT NULL,
    site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    ms      INTEGER NOT NULL DEFAULT 0,
    visits  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, site_id)
) WITHOUT ROWID;
