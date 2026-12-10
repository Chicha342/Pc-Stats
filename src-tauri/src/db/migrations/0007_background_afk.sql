-- v7: per-app background tracking and AFK periods.

-- 1 = count time whenever the process is running, even when not in the foreground.
ALTER TABLE apps ADD COLUMN track_background INTEGER NOT NULL DEFAULT 0;

-- Time a flagged app's process was running (independent of the foreground sessions).
-- Rows are inserted when the process is first seen and their end is moved forward
-- every few seconds, so a crash loses at most one checkpoint.
CREATE TABLE bg_sessions (
    id       INTEGER PRIMARY KEY,
    app_id   INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
    start_ms INTEGER NOT NULL,
    end_ms   INTEGER NOT NULL CHECK (end_ms >= start_ms)
);
CREATE INDEX idx_bg_sessions_app_start ON bg_sessions(app_id, start_ms);
CREATE INDEX idx_bg_sessions_start ON bg_sessions(start_ms);

-- Periods without keyboard/mouse input longer than the AFK threshold (screen unlocked).
-- start_ms is the last input, so it matches the time trimmed from sessions.
CREATE TABLE afk_periods (
    id       INTEGER PRIMARY KEY,
    start_ms INTEGER NOT NULL,
    end_ms   INTEGER NOT NULL CHECK (end_ms >= start_ms)
);
CREATE INDEX idx_afk_periods_start ON afk_periods(start_ms);
