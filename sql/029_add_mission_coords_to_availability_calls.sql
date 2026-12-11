-- 029_add_mission_coords_to_availability_calls.sql
ALTER TABLE availability_calls
  ADD COLUMN IF NOT EXISTS mission_lat DECIMAL(10, 7) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS mission_lon DECIMAL(10, 7) DEFAULT NULL;
