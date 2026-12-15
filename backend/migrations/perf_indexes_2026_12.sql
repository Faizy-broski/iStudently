-- Speed pass (2026-12-15): indexes for the lookups every page and dashboard makes.
-- Needs: nothing. Idempotent (IF NOT EXISTS). Safe to run twice.
-- Before it runs: everything works, these reads are just slower (sequential scans as data grows).
-- Each index is created in its own block: a table or column missing in this database is skipped
-- with a NOTICE instead of stopping the script. Run in the Supabase SQL editor.
--
-- Optional check first (lists what already exists):
--   select tablename, indexdef from pg_indexes where schemaname = 'public'
--   and tablename in ('student_enrollment','students','grievance_watchers','message_recipients','two_fa_sessions',
--     'school_settings','gradebook_grades','gradebook_assignments','student_assignments','course_periods',
--     'library_loans','library_book_copies','user_profile_permissions','schools','staff','academic_years',
--     'attendance_records','school_events','timetable_entries') order by 1;

do $$
declare
  stmt text;
  stmts text[] := array[
    -- Admin dashboard: enrollment of the year / per student
    'create index if not exists idx_student_enrollment_student on student_enrollment (student_id)',
    'create index if not exists idx_student_enrollment_year_campus on student_enrollment (academic_year_id, campus_id)',
    -- Sign-in: a student's own row
    'create index if not exists idx_students_profile on students (profile_id)',
    -- Sign-in: a staff member''s own row
    'create index if not exists idx_staff_profile on staff (profile_id)',
    -- Unread counts polled on every page
    'create index if not exists idx_grievance_watchers_profile on grievance_watchers (profile_id)',
    'create index if not exists idx_message_recipients_recipient_status on message_recipients (recipient_profile_id, status)',
    -- 2FA session check (users who must use 2FA)
    'create index if not exists idx_two_fa_sessions_profile_session on two_fa_sessions (profile_id, supabase_session_id)',
    'create index if not exists idx_two_fa_sessions_profile_expiry on two_fa_sessions (profile_id, expires_at)',
    -- School settings, 2FA config, module switches (read on every page)
    'create index if not exists idx_school_settings_school_campus on school_settings (school_id, campus_id)',
    -- Student dashboard
    'create index if not exists idx_gradebook_grades_student_graded on gradebook_grades (student_id, graded_at desc)',
    'create index if not exists idx_gradebook_grades_assignment_student on gradebook_grades (assignment_id, student_id)',
    'create index if not exists idx_gradebook_assignments_cp_due on gradebook_assignments (course_period_id, due_date)',
    'create index if not exists idx_student_assignments_assignment_student on student_assignments (assignment_id, student_id)',
    'create index if not exists idx_course_periods_course_teacher on course_periods (course_id, teacher_id)',
    'create index if not exists idx_timetable_entries_section_active on timetable_entries (section_id, is_active)',
    -- Library dashboard
    'create index if not exists idx_library_loans_school_status_due on library_loans (school_id, status, due_date)',
    'create index if not exists idx_library_loans_school_issue on library_loans (school_id, issue_date desc)',
    'create index if not exists idx_library_book_copies_school_status on library_book_copies (school_id, status)',
    -- Permissions (staff menus and checks)
    'create index if not exists idx_user_profile_permissions_profile on user_profile_permissions (profile_id)',
    -- School family lookups (campuses of a school)
    'create index if not exists idx_schools_parent on schools (parent_school_id)',
    -- Current academic year of a school
    'create index if not exists idx_academic_years_school_current on academic_years (school_id, is_current)',
    -- Attendance counts (dashboards count by school/day/status and by student/status)
    'create index if not exists idx_attendance_records_school_date_status on attendance_records (school_id, attendance_date, status)',
    'create index if not exists idx_attendance_records_student_date_status on attendance_records (student_id, attendance_date, status)',
    -- Calendar events on the admin dashboard
    'create index if not exists idx_school_events_school_end on school_events (school_id, end_at)'
  ];
begin
  foreach stmt in array stmts loop
    begin
      execute stmt;
    exception when undefined_table or undefined_column then
      raise notice 'skipped (table/column not in this database): %', stmt;
    end;
  end loop;
end $$;
