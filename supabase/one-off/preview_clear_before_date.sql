-- PREVIEW ONLY: changes nothing. Shows how many rows the "clear before a date" script would delete and keep.
-- Change the date on the first line of the "cut" part if you use another cut-off (it must match the clear script).
with cut as (select timestamptz '2026-12-29 00:00:00+00' as ts),
old_bk as (select id from public.bookings where created_date < (select ts from cut))
select 'bookings' as what,
       count(*) filter (where created_date < (select ts from cut)) as will_delete,
       count(*) filter (where created_date >= (select ts from cut)) as will_keep
  from public.bookings
union all select 'payments',
       count(*) filter (where created_date < (select ts from cut) or booking_id in (select id::text from old_bk)),
       count(*) filter (where created_date >= (select ts from cut) and booking_id not in (select id::text from old_bk)) from public.payments
union all select '  of those, payments dated on/after the cut-off but on a booking made before it (deleted too)',
       count(*) filter (where created_date >= (select ts from cut) and booking_id in (select id::text from old_bk)), 0 from public.payments
union all select 'expenses', count(*) filter (where created_date < (select ts from cut)), count(*) filter (where created_date >= (select ts from cut)) from public.expenses
union all select 'shift_reports', count(*) filter (where created_date < (select ts from cut)), count(*) filter (where created_date >= (select ts from cut)) from public.shift_reports
union all select 'porter_payouts', count(*) filter (where created_date < (select ts from cut)), count(*) filter (where created_date >= (select ts from cut)) from public.porter_payouts
union all select 'supervisor_commission_payouts', count(*) filter (where created_date < (select ts from cut)), count(*) filter (where created_date >= (select ts from cut)) from public.supervisor_commission_payouts
union all select 'gl_journals', count(*) filter (where created_date < (select ts from cut)), count(*) filter (where created_date >= (select ts from cut)) from public.gl_journals
union all select 'cash_transfers', count(*) filter (where created_date < (select ts from cut)), count(*) filter (where created_date >= (select ts from cut)) from public.cash_transfers
union all select 'notifications', count(*) filter (where created_date < (select ts from cut)), count(*) filter (where created_date >= (select ts from cut)) from public.notifications
union all select 'customers (passengers)',
       count(*) filter (where created_date < (select ts from cut) and user_id is null and not exists (select 1 from public.bookings b where b.customer_id = c.id and b.created_date >= (select ts from cut))),
       count(*) filter (where not (created_date < (select ts from cut) and user_id is null and not exists (select 1 from public.bookings b where b.customer_id = c.id and b.created_date >= (select ts from cut)))) from public.customers c
union all select 'audit_log (System logs)', count(*) filter (where at < (select ts from cut)), count(*) filter (where at >= (select ts from cut)) from public.audit_log
union all select 'KEPT always: profiles (user accounts)', 0, count(*) from public.profiles
union all select 'KEPT always: porters', 0, count(*) from public.porters;
