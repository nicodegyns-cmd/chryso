-- 035_create_user_monthly_availability_slots.sql
CREATE TABLE IF NOT EXISTS user_monthly_availability_slots (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_label VARCHAR(255) NOT NULL,
  availability_date DATE NOT NULL,
  slot_key VARCHAR(50) NOT NULL,
  slot_label VARCHAR(100) DEFAULT NULL,
  start_time VARCHAR(10) DEFAULT NULL,
  end_time VARCHAR(10) DEFAULT NULL,
  admin_status VARCHAR(20) DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, activity_label, availability_date, slot_key)
);

CREATE INDEX IF NOT EXISTS idx_user_monthly_avail_slots_date
  ON user_monthly_availability_slots(activity_label, availability_date);
