-- 028_add_mission_location_to_availability_calls.sql
ALTER TABLE availability_calls
  ADD COLUMN IF NOT EXISTS mission_location TEXT DEFAULT NULL;
