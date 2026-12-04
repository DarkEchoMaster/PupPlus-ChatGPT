-- Expanded facility management: staff access, check-ins, profile media, and operating settings.
ALTER TABLE facilities ADD COLUMN banner_data_url TEXT NOT NULL DEFAULT '';
ALTER TABLE facilities ADD COLUMN opening_hours TEXT NOT NULL DEFAULT '';
ALTER TABLE facilities ADD COLUMN timezone TEXT NOT NULL DEFAULT 'America/New_York';
ALTER TABLE facilities ADD COLUMN policies TEXT NOT NULL DEFAULT '';
ALTER TABLE facilities ADD COLUMN amenities TEXT NOT NULL DEFAULT '';

CREATE TABLE facility_staff (
 id TEXT PRIMARY KEY,
 facility_id TEXT NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role TEXT NOT NULL DEFAULT 'checkin' CHECK(role IN ('manager','checkin')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(facility_id,user_id)
);
CREATE INDEX facility_staff_user_idx ON facility_staff(user_id);

CREATE TABLE facility_staff_invites (
 id TEXT PRIMARY KEY,
 facility_id TEXT NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
 email TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'checkin' CHECK(role IN ('manager','checkin')),
 token_hash TEXT NOT NULL UNIQUE,
 expires_at TEXT NOT NULL,
 accepted_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX facility_staff_invites_facility_idx ON facility_staff_invites(facility_id);

CREATE TABLE facility_checkins (
 id TEXT PRIMARY KEY,
 facility_id TEXT NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
 booking_id TEXT REFERENCES bookings(id) ON DELETE CASCADE,
 reservation_id TEXT REFERENCES facility_reservations(id) ON DELETE CASCADE,
 checked_in_by TEXT NOT NULL REFERENCES users(id),
 checked_in_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((booking_id IS NOT NULL AND reservation_id IS NULL) OR (booking_id IS NULL AND reservation_id IS NOT NULL))
);
CREATE UNIQUE INDEX facility_checkins_booking_idx ON facility_checkins(booking_id) WHERE booking_id IS NOT NULL;
CREATE UNIQUE INDEX facility_checkins_reservation_idx ON facility_checkins(reservation_id) WHERE reservation_id IS NOT NULL;
