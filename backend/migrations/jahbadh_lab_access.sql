-- ============================================================================
-- Jahbadh Lab: per-school testing access
-- The super admin switches the lab on for the schools that take part in the testing phase
-- (super admin > school directory > "Jahbadh Lab access"). Run once in the Supabase SQL editor.
-- Safe to run again.
-- ============================================================================
ALTER TABLE school_settings ADD COLUMN IF NOT EXISTS jahbadh_lab_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN school_settings.jahbadh_lab_enabled IS
  'Jahbadh Lab testing access: true = the users of this school (and its campuses) may open the lab. Set by the super admin only.';
