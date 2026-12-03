PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS facilities (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id),
 name TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 address TEXT NOT NULL,
 city TEXT NOT NULL,
 phone TEXT DEFAULT '',
 email TEXT DEFAULT '',
 website TEXT DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS facility_spaces (
 id TEXT PRIMARY KEY,
 facility_id TEXT NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 sport TEXT NOT NULL,
 space_type TEXT NOT NULL DEFAULT 'court',
 capacity INTEGER NOT NULL DEFAULT 10,
 hourly_rate_cents INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','maintenance','inactive')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS facility_reservations (
 id TEXT PRIMARY KEY,
 facility_id TEXT NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
 space_id TEXT NOT NULL REFERENCES facility_spaces(id) ON DELETE CASCADE,
 customer_id TEXT NOT NULL REFERENCES users(id),
 starts_at TEXT NOT NULL,
 ends_at TEXT NOT NULL,
 total_cents INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled','completed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS facility_events (
 id TEXT PRIMARY KEY,
 facility_id TEXT NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 sport TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 starts_at TEXT NOT NULL,
 capacity INTEGER NOT NULL DEFAULT 20,
 price_cents INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published','cancelled')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_facilities_city_status ON facilities(city,status);
CREATE INDEX IF NOT EXISTS idx_spaces_facility ON facility_spaces(facility_id,status);
CREATE INDEX IF NOT EXISTS idx_facility_reservations_time ON facility_reservations(facility_id,starts_at,status);
CREATE INDEX IF NOT EXISTS idx_facility_events_time ON facility_events(facility_id,starts_at,status);
