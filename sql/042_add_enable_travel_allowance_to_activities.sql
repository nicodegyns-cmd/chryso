-- 042_add_enable_travel_allowance_to_activities.sql
-- Active le volet « Forfait déplacement » dans le formulaire de saisie heures

ALTER TABLE activities
  ADD COLUMN IF NOT EXISTS enable_travel_allowance BOOLEAN NOT NULL DEFAULT FALSE;

-- Compatibilité : les activités APS gardaient déjà ce volet automatiquement
UPDATE activities
SET enable_travel_allowance = TRUE
WHERE enable_travel_allowance = FALSE
  AND (
    LOWER(COALESCE(pay_type, '')) LIKE '%aps%'
    OR LOWER(COALESCE(ebrigade_activity_type, '')) LIKE '%aps%'
  );
