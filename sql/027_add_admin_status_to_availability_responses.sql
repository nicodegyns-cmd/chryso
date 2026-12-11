-- 027_add_admin_status_to_availability_responses.sql
ALTER TABLE availability_responses
  ADD COLUMN IF NOT EXISTS admin_status VARCHAR(20) DEFAULT NULL;
