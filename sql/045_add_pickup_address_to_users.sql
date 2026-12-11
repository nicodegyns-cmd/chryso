-- Adresse de prise en charge (INFI / MED), distincte de l'adresse du profil
ALTER TABLE users ADD COLUMN IF NOT EXISTS pickup_address TEXT DEFAULT NULL;
