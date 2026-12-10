-- Goals ("at least N min") and limits ("at most N min") per day.
CREATE TABLE goals (
    id          INTEGER PRIMARY KEY,
    kind        TEXT    NOT NULL CHECK (kind IN ('limit', 'goal')),
    scope       TEXT    NOT NULL CHECK (scope IN ('total', 'category', 'app', 'site')),
    target_id   INTEGER,                       -- category / app / site id; NULL for total
    minutes     INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 1440),
    weekdays    INTEGER NOT NULL DEFAULT 127,  -- bit 0 = Monday .. bit 6 = Sunday
    notify      INTEGER NOT NULL DEFAULT 1,
    enabled     INTEGER NOT NULL DEFAULT 1,
    created_ms  INTEGER NOT NULL
);

-- Notifications already shown (one per goal, day and level).
CREATE TABLE goal_alerts (
    goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    day     TEXT    NOT NULL,
    level   INTEGER NOT NULL,                  -- 80 = close to the limit, 100 = reached
    PRIMARY KEY (goal_id, day, level)
) WITHOUT ROWID;
