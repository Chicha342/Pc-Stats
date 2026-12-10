-- Music from Windows media sessions (GSMTC). Only track metadata, never audio.
CREATE TABLE tracks (
    id            INTEGER PRIMARY KEY,
    title         TEXT    NOT NULL,
    artist        TEXT    NOT NULL DEFAULT '',
    album         TEXT    NOT NULL DEFAULT '',
    duration_ms   INTEGER,
    cover         BLOB,
    cover_mime    TEXT,
    cover_checked INTEGER NOT NULL DEFAULT 0,
    first_seen    INTEGER NOT NULL,
    UNIQUE (title, artist, album)
);
CREATE INDEX tracks_artist ON tracks (artist);

-- One row per counted play (>= 30 s actually playing).
CREATE TABLE plays (
    id          INTEGER PRIMARY KEY,
    track_id    INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    source      TEXT    NOT NULL,
    start_ms    INTEGER NOT NULL,
    end_ms      INTEGER NOT NULL,
    listened_ms INTEGER NOT NULL
);
CREATE INDEX plays_start ON plays (start_ms);
CREATE INDEX plays_track ON plays (track_id);

CREATE TABLE daily_music (
    day      TEXT    NOT NULL,
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    ms       INTEGER NOT NULL DEFAULT 0,
    plays    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, track_id)
) WITHOUT ROWID;
