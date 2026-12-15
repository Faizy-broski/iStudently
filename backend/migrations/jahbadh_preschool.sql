-- Jahbadh Grades: pre-school levels (2026-12-14, test report issues 1 and 12).
-- The memo has no pre-school grade: pre-school («التمهيدي», روضة, KG) is marked with the grade 1 memo
-- but rolls over to grade 1, never grade 2. Run once; safe to re-run. Before this runs the backend
-- falls back to the level name.
ALTER TABLE jg_grade_level_map ADD COLUMN IF NOT EXISTS is_preschool BOOLEAN NOT NULL DEFAULT false;

-- Flag the levels already mapped whose name says pre-school, and move them to the grade 1 memo
-- (KG2 was suggested as grade 2 before).
UPDATE jg_grade_level_map m
SET is_preschool = true, grade_code = 1, updated_at = now()
FROM grade_levels g
WHERE g.id = m.grade_level_id
  AND m.is_preschool = false
  AND g.name ~* '(تمهيدي|روضة|رياض\s*ال[أا]طفال|حضانة|kindergarten|pre-?school|nursery|(^|[^a-z])kg\s*[0-9]?($|[^a-z]))';
