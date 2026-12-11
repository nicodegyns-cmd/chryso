-- 034_add_admin_status_to_monthly_availabilities.sql
ALTER TABLE user_monthly_availabilities
  ADD COLUMN IF NOT EXISTS admin_status VARCHAR(20) DEFAULT NULL;
