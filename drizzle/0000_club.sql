CREATE TABLE profiles (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '#b4f272', created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE rooms (code TEXT PRIMARY KEY, host TEXT NOT NULL, state TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE games (id TEXT PRIMARY KEY, payload TEXT NOT NULL, finished_at TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX games_finished ON games(finished_at);
