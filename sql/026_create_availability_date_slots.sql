-- 026_create_availability_date_slots.sql
-- Créneaux horaires + besoins par rôle (Ambulance)

CREATE TABLE IF NOT EXISTS availability_date_slots (
  id BIGSERIAL PRIMARY KEY,
  date_id BIGINT NOT NULL REFERENCES availability_dates(id) ON DELETE CASCADE,
  start_time VARCHAR(10) NOT NULL,
  end_time VARCHAR(10) NOT NULL,
  title VARCHAR(255) DEFAULT NULL,
  infi_needed INT NOT NULL DEFAULT 0,
  med_needed INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_availability_date_slots_date ON availability_date_slots(date_id);

ALTER TABLE availability_responses ADD COLUMN IF NOT EXISTS slot_id BIGINT DEFAULT NULL
  REFERENCES availability_date_slots(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_availability_responses_slot_user
  ON availability_responses(slot_id, user_id) WHERE slot_id IS NOT NULL;
