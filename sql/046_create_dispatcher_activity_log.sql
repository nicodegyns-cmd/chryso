-- 046_create_dispatcher_activity_log.sql
-- Journal de surveillance des accès dispatcheur (données personnelles sensibles)

CREATE TABLE IF NOT EXISTS dispatcher_activity_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT,
  email       VARCHAR(254),
  first_name  VARCHAR(120),
  last_name   VARCHAR(120),
  role        VARCHAR(64),
  action      VARCHAR(50) NOT NULL,
  risk        SMALLINT NOT NULL DEFAULT 0,
  ip_address  VARCHAR(64),
  user_agent  TEXT,
  details     JSONB,
  created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dispatcher_activity_created_at
  ON dispatcher_activity_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dispatcher_activity_user
  ON dispatcher_activity_log (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dispatcher_activity_action
  ON dispatcher_activity_log (action);
CREATE INDEX IF NOT EXISTS idx_dispatcher_activity_risk
  ON dispatcher_activity_log (risk DESC, created_at DESC);
