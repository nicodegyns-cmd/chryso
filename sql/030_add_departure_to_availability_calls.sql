-- 030_add_departure_to_availability_calls.sql
ALTER TABLE availability_calls
  ADD COLUMN IF NOT EXISTS departure_location TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS departure_lat DECIMAL(10, 7) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS departure_lon DECIMAL(10, 7) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS meeting_time VARCHAR(10) DEFAULT NULL;
