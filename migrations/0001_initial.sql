PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'player' CHECK(role IN ('player','club','admin')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS clubs (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL,
 description TEXT DEFAULT '', location TEXT NOT NULL, image_url TEXT DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS games (
 id TEXT PRIMARY KEY, organizer_type TEXT NOT NULL CHECK(organizer_type IN ('player','club')),
 organizer_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT DEFAULT '',
 venue TEXT NOT NULL, address TEXT NOT NULL, city TEXT NOT NULL,
 starts_at TEXT NOT NULL, duration_minutes INTEGER NOT NULL DEFAULT 90,
 format TEXT NOT NULL DEFAULT '7v7', skill_level TEXT NOT NULL DEFAULT 'all',
 price_cents INTEGER NOT NULL DEFAULT 0, capacity INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','full','cancelled','completed')),
 image_url TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS bookings (
 id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), player_id TEXT NOT NULL REFERENCES users(id),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled','refunded')),
 payment_reference TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_id, player_id)
);
CREATE INDEX IF NOT EXISTS idx_games_city_time ON games(city, starts_at, status);
CREATE INDEX IF NOT EXISTS idx_bookings_player ON bookings(player_id, created_at);