-- Icon extraction is attempted once per app (success or not).
ALTER TABLE apps ADD COLUMN icon_checked INTEGER NOT NULL DEFAULT 0;
