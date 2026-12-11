-- 044_create_document_templates.sql
-- Modèles de documents admin (mise en page + variables) et signatures utilisateurs

CREATE TABLE IF NOT EXISTS document_templates (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  html_content TEXT NOT NULL DEFAULT '',
  signature_mode VARCHAR(20) NOT NULL DEFAULT 'validate',
  signature_when VARCHAR(20) NOT NULL DEFAULT 'on_demand',
  is_template BOOLEAN NOT NULL DEFAULT TRUE,
  signature_display JSONB NOT NULL DEFAULT '{"title":true,"drawing":true,"name":true,"datetime":true,"ip":true}'::jsonb,
  created_by BIGINT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT document_templates_signature_mode_chk
    CHECK (signature_mode IN ('validate', 'drawn'))
);

CREATE INDEX IF NOT EXISTS idx_document_templates_updated
  ON document_templates(updated_at DESC);

CREATE TABLE IF NOT EXISTS document_assignments (
  id BIGSERIAL PRIMARY KEY,
  template_id BIGINT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  signed_at TIMESTAMP DEFAULT NULL,
  signer_ip VARCHAR(64) DEFAULT NULL,
  signature_image TEXT DEFAULT NULL,
  signed_pdf BYTEA DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT document_assignments_status_chk
    CHECK (status IN ('pending', 'signed'))
);

CREATE INDEX IF NOT EXISTS idx_document_assignments_user
  ON document_assignments(user_id, status);
CREATE INDEX IF NOT EXISTS idx_document_assignments_template
  ON document_assignments(template_id);

CREATE TABLE IF NOT EXISTS document_requests (
  id BIGSERIAL PRIMARY KEY,
  template_id BIGINT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMP DEFAULT NULL,
  reviewed_by BIGINT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
  note TEXT DEFAULT NULL,
  CONSTRAINT document_requests_status_chk
    CHECK (status IN ('pending', 'approved', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_document_requests_status
  ON document_requests(status, created_at DESC);
