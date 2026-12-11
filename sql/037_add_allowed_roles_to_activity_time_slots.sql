-- 037_add_allowed_roles_to_activity_time_slots.sql
ALTER TABLE activity_time_slots
  ADD COLUMN IF NOT EXISTS allowed_roles TEXT DEFAULT '["INFI","MED"]';
