-- Finance test report fixes (2026-12-16). Idempotent: safe to run twice.
-- Run in the Supabase SQL editor (take a backup first: it changes money column types).
--
-- Before it runs, the code still works:
--   * receipt numbers stay random (RP-xxxxxxxx) instead of sequential;
--   * a duplicate manual receipt number is refused by the API pre-check only;
--   * payment edits are not written to an audit table;
--   * amounts are stored with 2 decimals (100.555 → 100.56);
--   * payments on fees saved with the year "2026" stay out of the accounting totals.
-- Each part is its own block: a part that cannot run is skipped with a NOTICE, the others go on.

-- 1. Sequential receipt numbers per school, kind (RP payment / RF refund) and year (issue 15).
create table if not exists fee_receipt_counters (
  school_id uuid not null,
  kind text not null,
  year int not null,
  last_value bigint not null default 0,
  primary key (school_id, kind, year)
);
alter table fee_receipt_counters enable row level security;

create or replace function next_receipt_number(p_school_id uuid, p_kind text, p_year int)
returns bigint
language sql
security definer
set search_path = public
as $$
  insert into fee_receipt_counters as c (school_id, kind, year, last_value)
  values (p_school_id, p_kind, p_year, 1)
  on conflict (school_id, kind, year) do update set last_value = c.last_value + 1
  returning last_value;
$$;
revoke all on function next_receipt_number(uuid, text, int) from public, anon, authenticated;
grant execute on function next_receipt_number(uuid, text, int) to service_role;

-- 2. Audit of payment edits (issue 28).
create table if not exists fee_payment_audit (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  payment_id uuid not null,
  changed_by uuid,
  old_amount numeric(12,3),
  new_amount numeric(12,3),
  old_payment_date timestamptz,
  new_payment_date timestamptz,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists idx_fee_payment_audit_payment on fee_payment_audit (payment_id);
alter table fee_payment_audit enable row level security;

-- 3. A manual receipt number is unique per school (issue 29). Existing duplicates (e.g. the
--    tester's MAN-001 twice) are listed and the index is skipped until they are renamed.
do $$
declare dup record; n int := 0;
begin
  for dup in
    select f.school_id, p.manual_receipt_number, count(*) c
    from fee_payments p join student_fees f on f.id = p.student_fee_id
    where p.manual_receipt_number is not null and p.manual_receipt_number <> ''
    group by 1, 2 having count(*) > 1
  loop
    n := n + 1;
    raise notice 'duplicate manual receipt %, school %, % payments: rename all but one, then run this file again', dup.manual_receipt_number, dup.school_id, dup.c;
  end loop;
  if n = 0 then
    create unique index if not exists uq_fee_payments_manual_receipt
      on fee_payments (school_id, manual_receipt_number)
      where manual_receipt_number is not null and manual_receipt_number <> '';
  end if;
end $$;

-- 4. Fees saved with the calendar year ("2026") instead of the academic year name: the
--    accounting totals filter by the name, so their payments were missing (issue 5).
do $$
begin
  update student_fees f
  set academic_year = y.name
  from schools s
  join academic_years y on y.school_id = coalesce(s.parent_school_id, s.id) and y.is_current
  where s.id = f.school_id
    and f.academic_year ~ '^\d{4}$';
exception when others then
  raise notice 'academic year fix skipped: %', sqlerrm;
end $$;

-- 5. Three decimals for money (the Libyan dinar has 1,000 dirhams, issue 30).
--    student_fees.balance is a generated column: it is dropped and re-created around the change.
do $$
begin
  alter table student_fees drop column if exists balance;
  alter table student_fees
    alter column base_amount type numeric(12,3),
    alter column sibling_discount type numeric(12,3),
    alter column custom_discount type numeric(12,3),
    alter column late_fee_applied type numeric(12,3),
    alter column final_amount type numeric(12,3),
    alter column amount_paid type numeric(12,3);
  alter table student_fees add column balance numeric(12,3) generated always as (final_amount - amount_paid) stored;
exception when others then
  raise notice 'student_fees 3 decimals skipped (nothing changed in that table): %', sqlerrm;
end $$;

do $$
declare t record;
begin
  for t in select * from (values
    ('student_fees', 'services_amount'),
    ('fee_payments', 'amount'),
    ('fee_structures', 'amount'),
    ('student_fee_overrides', 'override_amount'),
    ('fee_adjustments', 'amount_before'),
    ('fee_adjustments', 'amount_after'),
    ('fee_adjustments', 'adjustment_amount'),
    ('accounting_incomes', 'amount'),
    ('accounting_payments', 'amount'),
    ('payee_payments', 'amount')
  ) as v(tbl, col)
  loop
    begin
      if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t.tbl and column_name = t.col) then
        execute format('alter table %I alter column %I type numeric(12,3)', t.tbl, t.col);
      end if;
    exception when others then
      raise notice '% .% skipped: %', t.tbl, t.col, sqlerrm;
    end;
  end loop;
end $$;
