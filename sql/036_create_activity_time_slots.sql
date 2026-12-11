-- 036_create_activity_time_slots.sql
-- Créneaux horaires proposés par activité (config admin)
CREATE TABLE IF NOT EXISTS activity_time_slots (
  id BIGSERIAL PRIMARY KEY,
  activity_label VARCHAR(255) NOT NULL,
  slot_key VARCHAR(50) NOT NULL,
  slot_label VARCHAR(100) NOT NULL,
  start_time VARCHAR(10) NOT NULL,
  end_time VARCHAR(10) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (activity_label, slot_key)
);

CREATE INDEX IF NOT EXISTS idx_activity_time_slots_label
  ON activity_time_slots(activity_label, sort_order);
