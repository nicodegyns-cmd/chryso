-- 041_create_security_events.sql
-- Journal des tentatives suspectes (pièges, sondages API, échecs de connexion)

CREATE TABLE IF NOT EXISTS security_events (
  id              BIGSERIAL PRIMARY KEY,
  event_type      VARCHAR(50) NOT NULL,
  severity        SMALLINT NOT NULL DEFAULT 1,
  ip_address      VARCHAR(64),
  user_agent      TEXT,
  method          VARCHAR(10),
  path            TEXT,
  query_string    TEXT,
  referer         TEXT,
  accept_language TEXT,
  email_attempted VARCHAR(254),
  token_present   BOOLEAN DEFAULT FALSE,
  extra           JSONB,
  created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_events_created_at ON security_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_ip ON security_events(ip_address);
CREATE INDEX IF NOT EXISTS idx_security_events_type ON security_events(event_type);
CREATE INDEX IF NOT EXISTS idx_security_events_severity ON security_events(severity DESC);
