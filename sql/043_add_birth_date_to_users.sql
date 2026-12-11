-- Date de naissance (synchro eBrigade birthdate) pour message d'anniversaire
ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE DEFAULT NULL;
