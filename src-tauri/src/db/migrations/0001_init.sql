-- PC Stats schema v1: apps, sessions, categories, daily aggregates, system events, settings.
-- All timestamps are UTC milliseconds since the Unix epoch.
-- `day` columns are the user's LOCAL calendar date, 'YYYY-MM-DD'.

CREATE TABLE categories (
    id          INTEGER PRIMARY KEY,
    key         TEXT    NOT NULL UNIQUE,          -- work | games | social | study | media | other | custom-*
    name        TEXT,                             -- user override; NULL = use localized key
    color       TEXT    NOT NULL,
    productivity INTEGER NOT NULL DEFAULT 0 CHECK (productivity BETWEEN -2 AND 2),
    sort        INTEGER NOT NULL DEFAULT 0
);

INSERT INTO categories (key, color, productivity, sort) VALUES
    ('work',   '#5b6cff',  2, 0),
    ('study',  '#22b8cf',  2, 1),
    ('games',  '#ff7a45', -1, 2),
    ('social', '#ff4d94', -1, 3),
    ('media',  '#a855f7',  0, 4),
    ('other',  '#8a93a6',  0, 5);

CREATE TABLE apps (
    id           INTEGER PRIMARY KEY,
    exe_path     TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    exe_name     TEXT    NOT NULL,
    display_name TEXT    NOT NULL,                -- from FileDescription, else exe stem
    alias        TEXT,                            -- user rename
    category_id  INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    is_game      INTEGER NOT NULL DEFAULT 0,      -- 0 no, 1 auto-detected, 2 user-marked
    game_source  TEXT,
    ignored      INTEGER NOT NULL DEFAULT 0,
    icon         BLOB,
    first_seen   INTEGER NOT NULL,
    last_seen    INTEGER NOT NULL
);
CREATE INDEX idx_apps_category ON apps(category_id);

CREATE TABLE sessions (
    id       INTEGER PRIMARY KEY,
    app_id   INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    start_ms INTEGER NOT NULL,
    end_ms   INTEGER NOT NULL CHECK (end_ms >= start_ms),
    title    TEXT,
    closed   INTEGER NOT NULL DEFAULT 0          -- 0 = still open (crash recovery closes it)
);
CREATE INDEX idx_sessions_start ON sessions(start_ms);
CREATE INDEX idx_sessions_app_start ON sessions(app_id, start_ms);
CREATE INDEX idx_sessions_open ON sessions(closed) WHERE closed = 0;

-- Per-day per-app totals (sessions split at local midnight).
CREATE TABLE daily_app (
    day      TEXT    NOT NULL,
    app_id   INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    ms       INTEGER NOT NULL DEFAULT 0,
    sessions INTEGER NOT NULL DEFAULT 0,         -- counted on the day the session starts
    longest_ms INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, app_id)
) WITHOUT ROWID;
CREATE INDEX idx_daily_app_app ON daily_app(app_id, day);

-- Active (non-AFK) time per local hour.
CREATE TABLE daily_hour (
    day  TEXT    NOT NULL,
    hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
    ms   INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, hour)
) WITHOUT ROWID;

CREATE TABLE system_events (
    id    INTEGER PRIMARY KEY,
    ts_ms INTEGER NOT NULL,
    kind  TEXT    NOT NULL CHECK (kind IN ('start', 'stop', 'boot', 'lock', 'unlock', 'sleep', 'resume'))
);
CREATE INDEX idx_system_events_ts ON system_events(ts_ms);

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL                          -- JSON
) WITHOUT ROWID;
