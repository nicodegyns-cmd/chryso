-- Notifications in-app (miroir des e-mails) + appareils pour les futures notifications push.
-- Le site web n'affiche rien de tout ça : c'est lu par l'application mobile.

CREATE TABLE IF NOT EXISTS app_notifications (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email         VARCHAR(254) NOT NULL,
  kind          VARCHAR(64) NOT NULL DEFAULT 'message',
  title         VARCHAR(255) NOT NULL,
  body          TEXT NOT NULL,
  href          VARCHAR(500),
  email_subject VARCHAR(500),
  read_at       TIMESTAMP,
  created_at    TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_notifications_user_created
  ON app_notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_app_notifications_user_unread
  ON app_notifications (user_id)
  WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS app_push_devices (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform     VARCHAR(16) NOT NULL,
  token        TEXT NOT NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMP NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, token)
);

CREATE INDEX IF NOT EXISTS idx_app_push_devices_user
  ON app_push_devices (user_id);
