-- 040_create_user_deletion_audit.sql
-- Journal des suppressions de comptes (audit + récupération)

CREATE TABLE IF NOT EXISTS user_deletion_audit (
  id BIGSERIAL PRIMARY KEY,
  deleted_user_id BIGINT NOT NULL,
  deleted_email VARCHAR(254),
  deleted_first_name VARCHAR(100),
  deleted_last_name VARCHAR(100),
  deleted_role VARCHAR(255),
  deleted_by_admin_id BIGINT,
  deleted_by_admin_email VARCHAR(254),
  ip_address VARCHAR(64),
  user_agent TEXT,
  prestation_count INT NOT NULL DEFAULT 0,
  invoice_count INT NOT NULL DEFAULT 0,
  document_count INT NOT NULL DEFAULT 0,
  user_snapshot JSONB,
  deleted_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_deletion_audit_deleted_at ON user_deletion_audit(deleted_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_deletion_audit_deleted_user_id ON user_deletion_audit(deleted_user_id);
CREATE INDEX IF NOT EXISTS idx_user_deletion_audit_deleted_email ON user_deletion_audit(LOWER(deleted_email));
