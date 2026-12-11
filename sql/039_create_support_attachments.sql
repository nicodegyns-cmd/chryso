-- 039_create_support_attachments.sql
-- Pièces jointes (images) pour les messages support

CREATE TABLE IF NOT EXISTS support_attachments (
  id BIGSERIAL PRIMARY KEY,
  uploader_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id BIGINT DEFAULT NULL REFERENCES support_messages(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_data BYTEA NOT NULL,
  file_size INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_support_attachments_message ON support_attachments(message_id);
CREATE INDEX IF NOT EXISTS idx_support_attachments_uploader ON support_attachments(uploader_id);
