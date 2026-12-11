-- 031_add_mission_time_to_availability_calls.sql
ALTER TABLE availability_calls
  ADD COLUMN IF NOT EXISTS mission_time VARCHAR(10) DEFAULT NULL;
