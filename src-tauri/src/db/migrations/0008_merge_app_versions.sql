-- One program can end up as several app rows: a new version installs into a new
-- folder (Microsoft Store, Squirrel apps) or the exe is renamed (PC Stats 1.0.1.exe).
-- Rows with the same display name (from the exe's FileDescription) are merged into
-- the oldest one. Generic names that many unrelated programs share ("Electron",
-- "Python", ...) also need the same exe name. Keep in sync with store::merge_key.

CREATE TEMP TABLE app_key AS
SELECT id, last_seen, exe_path,
       CASE WHEN trim(display_name) = ''
                 OR lower(trim(display_name)) IN ('electron', 'python', 'pythonw', 'java(tm) platform se binary', 'openjdk platform binary',
                                                 'node.js javascript runtime', 'node.js', 'nw.js', 'chromium', 'microsoft edge webview2',
                                                 'windows command processor', 'console window host', 'com surrogate', 'runtime broker',
                                                 'application frame host', 'host process for windows services')
            THEN lower(trim(display_name)) || '|' || lower(exe_name)
            ELSE lower(trim(display_name))
       END AS k
FROM apps;

CREATE TEMP TABLE app_merge AS
SELECT a.id AS old_id, g.keep_id
FROM app_key a
JOIN (SELECT k, MIN(id) AS keep_id FROM app_key GROUP BY k HAVING COUNT(*) > 1) g ON g.k = a.k
WHERE a.id <> g.keep_id;

-- The merged app takes the path seen most recently (icons, background tracking, game rules).
CREATE TEMP TABLE app_newest AS
SELECT g.keep_id,
       (SELECT a.exe_path FROM app_key a WHERE a.k = (SELECT k FROM app_key WHERE id = g.keep_id)
        ORDER BY a.last_seen DESC, a.id DESC LIMIT 1) AS exe_path
FROM (SELECT DISTINCT keep_id FROM app_merge) g;

UPDATE sessions SET app_id = (SELECT keep_id FROM app_merge WHERE old_id = sessions.app_id)
WHERE app_id IN (SELECT old_id FROM app_merge);

UPDATE bg_sessions SET app_id = (SELECT keep_id FROM app_merge WHERE old_id = bg_sessions.app_id)
WHERE app_id IN (SELECT old_id FROM app_merge);

INSERT INTO daily_app (day, app_id, ms, sessions, longest_ms)
SELECT d.day, m.keep_id, d.ms, d.sessions, d.longest_ms
FROM daily_app d JOIN app_merge m ON m.old_id = d.app_id
WHERE 1
ON CONFLICT (day, app_id) DO UPDATE SET
    ms = ms + excluded.ms,
    sessions = sessions + excluded.sessions,
    longest_ms = MAX(longest_ms, excluded.longest_ms);
DELETE FROM daily_app WHERE app_id IN (SELECT old_id FROM app_merge);

UPDATE goals SET target_id = (SELECT keep_id FROM app_merge WHERE old_id = goals.target_id)
WHERE scope = 'app' AND target_id IN (SELECT old_id FROM app_merge);

-- Keep what the user set on any of the copies.
UPDATE apps SET
    alias = COALESCE(alias, (SELECT o.alias FROM apps o JOIN app_merge m ON m.old_id = o.id
                             WHERE m.keep_id = apps.id AND o.alias IS NOT NULL ORDER BY o.last_seen DESC LIMIT 1)),
    is_game = MAX(is_game, COALESCE((SELECT MAX(o.is_game) FROM apps o JOIN app_merge m ON m.old_id = o.id WHERE m.keep_id = apps.id), 0)),
    game_source = COALESCE(game_source, (SELECT o.game_source FROM apps o JOIN app_merge m ON m.old_id = o.id
                                         WHERE m.keep_id = apps.id AND o.game_source IS NOT NULL LIMIT 1)),
    track_background = MAX(track_background, COALESCE((SELECT MAX(o.track_background) FROM apps o JOIN app_merge m ON m.old_id = o.id WHERE m.keep_id = apps.id), 0)),
    icon = COALESCE(icon, (SELECT o.icon FROM apps o JOIN app_merge m ON m.old_id = o.id
                           WHERE m.keep_id = apps.id AND o.icon IS NOT NULL ORDER BY o.last_seen DESC LIMIT 1)),
    first_seen = MIN(first_seen, COALESCE((SELECT MIN(o.first_seen) FROM apps o JOIN app_merge m ON m.old_id = o.id WHERE m.keep_id = apps.id), first_seen)),
    last_seen = MAX(last_seen, COALESCE((SELECT MAX(o.last_seen) FROM apps o JOIN app_merge m ON m.old_id = o.id WHERE m.keep_id = apps.id), last_seen))
WHERE id IN (SELECT keep_id FROM app_merge);

DELETE FROM apps WHERE id IN (SELECT old_id FROM app_merge);

UPDATE apps SET exe_path = (SELECT exe_path FROM app_newest WHERE keep_id = apps.id)
WHERE id IN (SELECT keep_id FROM app_newest);

DROP TABLE app_key;
DROP TABLE app_merge;
DROP TABLE app_newest;
