CREATE TABLE trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  url TEXT NOT NULL,
  host TEXT NOT NULL,
  artist TEXT,
  title TEXT,
  gave_artist TEXT NOT NULL,
  gave_title TEXT NOT NULL,
  reason TEXT NOT NULL
);

CREATE INDEX trades_created_at ON trades (created_at);
