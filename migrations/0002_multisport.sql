ALTER TABLE games ADD COLUMN sport TEXT NOT NULL DEFAULT 'Soccer';
ALTER TABLE games ADD COLUMN activity_type TEXT NOT NULL DEFAULT 'Pickup game';
CREATE INDEX IF NOT EXISTS idx_games_sport_activity ON games(sport, activity_type, starts_at, status);
