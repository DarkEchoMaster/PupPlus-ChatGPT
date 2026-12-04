-- Facility owners can independently allow or block app-based check-in at the door.
ALTER TABLE facilities ADD COLUMN door_checkin_enabled INTEGER NOT NULL DEFAULT 1 CHECK (door_checkin_enabled IN (0,1));
