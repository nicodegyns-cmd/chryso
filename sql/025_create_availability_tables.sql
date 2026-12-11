-- 025_create_availability_tables.sql
-- Appels à disponibilité locaux (alternative à eBrigade pour l'inscription aux dates)

CREATE TABLE IF NOT EXISTS availability_calls (
  id BIGSERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  activity_id BIGINT DEFAULT NULL REFERENCES activities(id) ON DELETE SET NULL,
  deadline_date DATE DEFAULT NULL,
  activity_label VARCHAR(255) DEFAULT NULL,
  mission_location TEXT DEFAULT NULL,
  mission_lat DECIMAL(10, 7) DEFAULT NULL,
  mission_lon DECIMAL(10, 7) DEFAULT NULL,
  mission_time VARCHAR(10) DEFAULT NULL,
  departure_location TEXT DEFAULT NULL,
  departure_lat DECIMAL(10, 7) DEFAULT NULL,
  departure_lon DECIMAL(10, 7) DEFAULT NULL,
  meeting_time VARCHAR(10) DEFAULT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  created_by BIGINT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_availability_calls_status ON availability_calls(status);
CREATE INDEX IF NOT EXISTS idx_availability_calls_deadline ON availability_calls(deadline_date);

CREATE TABLE IF NOT EXISTS availability_dates (
  id BIGSERIAL PRIMARY KEY,
  call_id BIGINT NOT NULL REFERENCES availability_calls(id) ON DELETE CASCADE,
  slot_date DATE NOT NULL,
  label VARCHAR(255) DEFAULT NULL,
  start_time VARCHAR(10) DEFAULT NULL,
  end_time VARCHAR(10) DEFAULT NULL,
  max_slots INT DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_availability_dates_call ON availability_dates(call_id);
CREATE INDEX IF NOT EXISTS idx_availability_dates_slot_date ON availability_dates(slot_date);

CREATE TABLE IF NOT EXISTS availability_responses (
  id BIGSERIAL PRIMARY KEY,
  date_id BIGINT NOT NULL REFERENCES availability_dates(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  response VARCHAR(20) NOT NULL DEFAULT 'available',
  comment TEXT DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(date_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_availability_responses_date ON availability_responses(date_id);
CREATE INDEX IF NOT EXISTS idx_availability_responses_user ON availability_responses(user_id);
