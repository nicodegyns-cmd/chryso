-- 033_create_user_monthly_availabilities.sql
-- Disponibilités mensuelles par utilisateur et par activité

CREATE TABLE IF NOT EXISTS user_monthly_availabilities (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_label VARCHAR(255) NOT NULL,
  availability_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'available',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, activity_label, availability_date)
);

CREATE INDEX IF NOT EXISTS idx_user_monthly_avail_user_activity
  ON user_monthly_availabilities(user_id, activity_label);

CREATE INDEX IF NOT EXISTS idx_user_monthly_avail_date
  ON user_monthly_availabilities(availability_date);
