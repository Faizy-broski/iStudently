-- ============================================================================
-- Miqat: two tables the code uses but the database does not have
--   miqat_pattern_flags          -> GET /api/miqat/reports/flags returned 500 (Miqat Reports page)
--                                   and the nightly job could not save pattern flags
--   miqat_staff_rotating_secrets -> staff rotating QR secrets could not be stored
-- Safe to run again. Service role only (RLS on, no policies): the API is the single way in.
-- ============================================================================

CREATE TABLE IF NOT EXISTS miqat_pattern_flags (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id        uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  person_id        uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  flag_type        text NOT NULL,
  details          jsonb NOT NULL DEFAULT '{}'::jsonb,
  detected_at      timestamptz NOT NULL DEFAULT now(),
  acknowledged_by  uuid REFERENCES profiles(id) ON DELETE SET NULL,
  acknowledged_at  timestamptz
);

CREATE INDEX IF NOT EXISTS idx_miqat_pattern_flags_school_open
  ON miqat_pattern_flags (school_id, detected_at DESC) WHERE acknowledged_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_miqat_pattern_flags_person
  ON miqat_pattern_flags (person_id, flag_type, detected_at DESC);

ALTER TABLE miqat_pattern_flags ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS miqat_staff_rotating_secrets (
  person_id   uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  secret_ref  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE miqat_staff_rotating_secrets ENABLE ROW LEVEL SECURITY;

-- Make PostgREST see the new tables immediately.
NOTIFY pgrst, 'reload schema';
