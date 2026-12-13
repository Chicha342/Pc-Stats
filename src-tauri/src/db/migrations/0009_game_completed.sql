-- When the user marked a game as completed ("Прошёл"); NULL = not completed.
ALTER TABLE apps ADD COLUMN completed_at INTEGER;
