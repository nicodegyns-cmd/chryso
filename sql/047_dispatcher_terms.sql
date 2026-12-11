-- 047_dispatcher_terms.sql
-- Acceptation obligatoire des CGU / confidentialité spécifiques dispatcheur

ALTER TABLE users ADD COLUMN IF NOT EXISTS accepted_dispatcher_cgu BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS accepted_dispatcher_privacy BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS accepted_dispatcher_at TIMESTAMP DEFAULT NULL;
