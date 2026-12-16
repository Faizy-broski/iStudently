# Database migrations (Studently)

SQL is run **by hand in the Supabase SQL editor**. There is no migration runner and no
applied-migrations table, so **this file is the record**: tick the status column when you run a file and
date it. Files live in `backend/migrations/`.

**Always take a backup first** (see `docs/ops/RUNBOOK.md`, section "backups"). One Supabase project holds
the data (no staging), so every run here is a production run.

Legend for "if NOT run": **open** = the code keeps working without the feature (optional limits only);
**closed** = the feature is denied; **off** = the feature does nothing or answers "not set up";
**errors** = the affected screens fail.

## 1. Run-once checklist (what the current code needs, in order)

Status: `?` = unknown, `done` = run (date). Tick by editing this file.

| # | File | Adds | Idempotent | If NOT run | Status |
|---|------|------|-----------|-----------|--------|
| 1 | `jahbadh_grades.sql` | `jg_*` tables (rules, marks, locks, settings, immutable audit log) | Yes (`IF NOT EXISTS`, `DROP TRIGGER IF EXISTS`) | errors: Jahbadh grades pages/API (other modules unaffected) | done (2026-11-09) |
| 2 | `jahbadh_grades_seed.sql` | memo 2024-25 template rows (`school_id` NULL) | Yes (`ON CONFLICT`) | errors: no rules to set up from | done (2026-11-09) |
| 3 | `jahbadh_report_cards.sql` | activity records, school days, report-card settings, publications | Yes | errors: report cards | done (2026-11-09) |
| 4 | `jahbadh_analytics.sql` | test analyses, rubrics | Yes | errors: item analysis, rubrics | done (2026-11-09) |
| 5 | `jahbadh_control.sql` | `jc_*` exam-control tables (sessions, secrets, scores, appeals, append-only logs) | Yes | errors: exam control | done (2026-11-09) |
| 6 | `jahbadh_wave1_2026_2027.sql` | sub-items, monthly marks, Art. 122/51 settings, year to memo link | Yes | errors: 2026-27 memo features | done (2026-11-09) |
| 7 | `jahbadh_grades_seed_2026_2027.sql` | memo 2026-27 template (needs #6 first) | Yes (`ON CONFLICT`) | errors: no 2026-27 template | done (2026-11-09) |
| 8 | `jahbadh_wave2_data.sql` | daily attendance per stage, homeroom teachers | Yes | errors: Wave 2 data workflows | ? |
| 9 | `jahbadh_wave2.sql` | student card fields, second-round timetable | Yes | errors: Wave 2 outputs | ? |
| 10 | `jahbadh_wave3_control.sql` | exam parts, second-round subjects, audit sample (needs #5, #6, #9) | Yes | errors: exam parts / second round | ? |
| 11 | `jahbadh_wave5.sql` | insight/admin tables, append-only approvals and verification codes | Yes | errors: Wave 5 tools, public verify codes | ? |
| 12 | `jahbadh_wave6.sql` | assessment tools (answer sheets, archive, objectives) | Yes | errors: Wave 6 tools | ? |
| 13 | `vlaby_devices.sql` | `school_settings.vlaby_device_limit`, `vlaby_devices` table | Yes | **open**: no device limit is enforced (check fails open, super admin exempt anyway) | ? |
| 14 | `jahbadh_lab_access.sql` | `school_settings.jahbadh_lab_enabled` (default false) | Yes | **closed**: only roles in `JAHBADH_LAB_BETA_ROLES` (default `super_admin`) can open the lab; per-school switch cannot work (missing column is treated as "not enabled") | ? |
| 15 | `jahbadh_lab_devices.sql` | `school_settings.jahbadh_lab_device_limit`, lab devices table (run after #14) | Yes | **open**: no lab device limit (`utils/lab-devices.ts` fails open) | ? |
| 16 | `user_role_counselor.sql` | adds `counselor` to enum `user_role` (run alone) | Yes | **closed**: creating staff titled "Counselor" fails with 500 | ? |
| 17 | `miqat_missing_tables.sql` | creates `miqat_pattern_flags` and `miqat_staff_rotating_secrets` (missing in the DB) | Yes | **closed**: Miqat Reports page returns 500; pattern flags and staff QR secrets cannot be saved | ? |
| 16 | `qirtasi_curriculum_per_school.sql` | `school_id` on every Qirtasi level, one curriculum tree per main school | Yes (guarded steps; existing rows are assigned to an owner school, read the notice it prints) | errors/mixed: backend `curriculum.service.ts` scopes every query by `school_id`, so run it **before** deploying that backend | ? |
| 17 | `historical_grades.sql` | `history_marking_periods`, `student_history_marking_periods`, `historical_grades` (RLS on, no policies) | Yes | errors: the two Historical Grades admin pages | ? |
| 18 | `inspection_media_phone_audio.sql` | allows `audio/x-m4a`, `audio/wav` etc. on the `inspection-media` bucket | Yes (one `UPDATE`) | off: voice notes from phones are rejected by the bucket | ? |
| 19 | `discipline_library_related.sql` | `discipline_referrals.library_related` + index | Yes | errors: librarians' Discipline page and the "Library-related" filter fail; run **before** the backend that uses it | ? |
| 20 | `jahbadh_preschool.sql` | `jg_grade_level_map.is_preschool`; flags mapped pre-school levels (التمهيدي, روضة, KG) and moves them to the grade 1 memo | Yes | **open**: the level name decides pre-school (rollover still sends it to grade 1) | run 2026-12-15 |
| 20 | `account_deletion_requests.sql` | `account_deletion_requests` table | Yes | off: in-app Delete account answers 503 "not set up yet" (store requirement, run before release) | ? |
| 21 | `mobile_push_tokens.sql` | `mobile_push_tokens` table | Yes | off: phones get no push (web push unaffected; the sender skips quietly on a missing table) | ? |
| 22 | `203_fix_get_grade_with_stats_numeric_order.sql` | recreates `get_grade_with_stats()` with `order_index numeric(10,4)` | Yes (`DROP FUNCTION IF EXISTS` + create) | errors: grade stats RPC when fractional `order_index` values exist (needs `202_grade_levels_fractional_order.sql` applied first; its ALTER TYPE is re-runnable but its function patch step failed silently, which is why 203 exists; status of 197-202 is `?`, they predate this record) | ? |
| 23 | `204_search_students_for_library_grade_id.sql` | `search_students_for_library()` also returns `grade_level_id` | Yes (drop + create) | errors: fee generation for one student reports "no grade level" | ? |
| 24 | `perf_indexes_2026_12.sql` | Speed pass: indexes for sign-in, unread counts, 2FA, settings, dashboards, library, attendance counts (each skipped with a notice if its table/column is missing) | Yes | works, slower as data grows (no behaviour change) | run 2026-12-15 |
| 25 | `finance_fixes_2026_12.sql` | Finance report: sequential receipt numbers (`fee_receipt_counters` + RPC `next_receipt_number`), `fee_payment_audit`, unique manual receipt per school (skipped with a NOTICE while duplicates exist), fees saved with year "2026" → academic year name, money columns to 3 decimals (`numeric(12,3)`, `student_fees.balance` re-created). Each part its own block. **Back up first.** | Yes | random receipt numbers, no edit audit, API-only duplicate check, 2 decimals, "2026" fees out of accounting totals | ? |

### Notes on 22 and 23
- 204 declares `grade_level VARCHAR(20)` (and other `VARCHAR` columns). `CLAUDE.md` records that the live
  RPC returns `text` where `character varying` is expected: the code falls back to a direct query
  (`student.service.ts`), so nothing breaks, but the RPC is not used. **Open**: a new migration that
  redefines the RPC with `TEXT` return columns (or casts) is still needed. Not written here.
- **Never run `MANUAL_RUN_IN_SUPABASE.sql` after 204**: it drops `search_students_for_library` `CASCADE`
  and recreates the older shape (no `grade_level_id`), undoing 204.

### Optional one-time fix: Qirtasi grade order
Run once after #16 if grades show in the wrong order (G1, G10, G11, G2 ...). It is safe to re-run.
Status: `?`
```sql
update qirtasi_grades set sort_order = substring(code from 2)::int where code ~ '^G[0-9]+$';
```

### Reading the status column
- Jahbadh files 1-7 were run on 2026-11-09 (CLAUDE.md). Files 8-12 were built 2026-11-10 and the user
  runs them in the order shown; nothing in the repo records that they were run, so they stay `?`.
- Release checklist for the mobile app repeats the database part: `docs/mobile/07-RELEASE-CHECKLIST.md`
  section 4 (files 17-21). It does not list 13-16, 22, 23 or the Jahbadh files; this file is the full list.
- Not yet built (no migration exists): Jahbadh Wave 4 and Wave 7; per-user notification preferences
  (`user_notification_preferences`); parent-agreement enforcement.

## 2. Do NOT run in production

These 20 files in `backend/migrations/` are one-off debugging, inspection, cleanup, seed or personal
scripts. They are not part of the schema. Several delete or insert data. Recommended (not done): move them
to `backend/migrations/dev-only/` so nobody runs them by mistake.

| File | Why not |
|------|---------|
| `MANUAL_RUN_IN_SUPABASE.sql` | Starts with `DROP FUNCTION ... CASCADE` (library eligibility and `search_students_for_library`); recreates the old function shape and would undo 204 |
| `analyze_school_campus_structure.sql` | Analysis queries only |
| `check_campus_link_faizanhashmi603.sql` | Personal check for one developer's test accounts (hardcoded emails) |
| `check_school_id_match.sql` | Diagnostic queries |
| `check_staff_roles_current.sql` | Diagnostic queries |
| `check_student_creation.sql` | Diagnostic queries |
| `cleanup_academics_students_teachers_parents.sql` | Deletes timetable, periods, exam results and more ("permanently deletes data") |
| `cleanup_orphaned_users.sql` | Lists orphaned auth users; the `DELETE FROM auth.users` step is meant to be uncommented by hand |
| `debug_campus_structure.sql` | Debug queries |
| `debug_fee_generation.sql` | Debug queries |
| `debug_fee_generation_step_by_step.sql` | Debug queries |
| `debug_grade_level_update.sql` | Debug script with a test update; needs a hand-edited user id |
| `debug_librarian_academic_years.sql` | Debug queries |
| `debug_staff_schema.sql` | Debug queries |
| `debug_student_campus.sql` | Debug queries |
| `debug_why_only_admin_shows.sql` | Debug queries |
| `seed_dummy_data_faizanhashmi603.sql` | Creates a demo school with users on a developer's personal email addresses (writes to `auth.*`) |
| `seed_more_students_faizanhashmi603.sql` | Inserts more dummy students for the same personal accounts |
| `test_academics_updates.sql` | Test script with a placeholder user id |
| `verify_campus_ids.sql` | Diagnostic queries |

Also treat with care: `fix_campus_data_assignment.sql` (a guided helper whose first step is "check current
data"). The other `fix_*.sql` files are historical one-time repairs that were applied already; they are not
in the checklist and should not be re-run without reading them.

If a demo school is wanted for store reviewers, build it through the app/web (see
`docs/ops/MOBILE-RELEASE-PREP.md`), not with the seed scripts above.

## 3. Schema is not reproducible from the repo (biggest remaining operational risk)

`backend/migrations/` is not a complete history (143 files; the numbered series starts at 197). Measured
on 2026-12-03 with a grep-based count:

- Table names referenced in backend code as `.from('<table>')` (non-test `src/**/*.ts`): **405**.
- Of those, with a `CREATE TABLE` somewhere in `backend/migrations/`: **130**.
- **Without any `CREATE TABLE`: 275** (about 68%). The earlier estimate "about 300 of 415" was slightly high;
  the count excludes `.from(variable)` calls and RPC-only objects, and the storage bucket name, and a few
  names may be views. Core tables such as `courses`, `course_periods`, `events`, `books`,
  `discipline_referrals`, `final_grades`, `gradebook_*`, `billing_*`, `fina_*` are in this group.
- Referenced-but-missing files:
  - `supabase/migrations/20260912_create_mizan_minimal.sql` (cited in
    `backend/src/services/mizan/mizan.service.ts`): no such file exists anywhere in the repo (there is no
    `supabase/` folder), and no `CREATE TABLE` for `mizan_accounts`, `mizan_ledger_entries`,
    `mizan_vouchers` exists in `backend/migrations/`.
  - `migrations/220_create_push_subscriptions.sql` (cited in `docs/mobile/04-AUDIT-FINDINGS.md`): not in
    the repo (migrations stop at 204 in the numbered series), and `push_subscriptions` has no `CREATE` anywhere.
  - Both sets of tables exist in the live database only; if the project is lost they cannot be rebuilt
    from git. (`200_accounting_schema_reconstruction.sql` shows this was hit once before.)

**User action (do both, soon):**
1. Export a schema-only dump and commit it as the baseline:
   `supabase db dump --schema-only -f backend/migrations/baseline/schema.sql` (or
   `pg_dump --schema-only --no-owner --no-privileges "$DATABASE_URL" > backend/migrations/baseline/schema.sql`).
   Review it for secrets before committing (schema only, no data). Redo it after each batch of migrations.
2. Enable Supabase Point-in-Time Recovery (and confirm daily backups) for the one production project.

## 4. Writing new migrations

1. **Idempotent**: `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`,
   `DROP ... IF EXISTS` before re-creating triggers/functions, `ON CONFLICT` for seeds. Safe to run twice.
2. **Name**: dated or numbered, lowercase snake case, purpose in the name
   (e.g. `20261203_add_x_to_y.sql`). Never name a file `debug_`, `check_`, `test_` or with a person's name.
3. **Header comment**: purpose, which earlier file it needs, and **how the code behaves before it runs**.
4. **Fail direction**: code reading the new object must **fail closed** for security features (access,
   permissions, anything that gates data), and may fail **open** only for optional limits (like device
   limits). Treat missing table/column (`42P01`, `42703`, `PGRST205`) explicitly.
5. RLS on, no policies, for tables only the backend (service role) touches.
6. **Update this file in the same change**: add the row to section 1 with idempotent/if-not-run/status `?`.
7. Never put one-off data repairs or debug queries in `backend/migrations/` (use `dev-only/`).
8. Back up first; run in the SQL editor; then tick the status and date it here.
