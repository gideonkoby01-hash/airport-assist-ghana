-- CLEAR EVERYTHING CREATED BEFORE A DATE. THIS CANNOT BE UNDONE.
-- Deletes the bookings, payments, receipts, ratings, discount redemptions, expenses, bank transfers, shift reports, porter and
-- supervisor payout records, ledger journals, closed months, notifications, email and text logs, access requests and System logs that
-- were CREATED BEFORE the cut-off below (Ghana time = UTC). Everything created on or after it is kept.
-- Also deleted: the passenger records (and their notes) of the deleted bookings, unless that passenger has a booking that is kept.
-- KEPT, always: every user account and sign-in, staff roles and permissions, the supervisor directory, shift rosters, the porter
-- register and porter logins, settings and saved keys, services, lounges, discount codes (their use counts are recounted) and the chart
-- of accounts. Booking references are not restarted, so kept bookings keep their numbers.
-- Run the preview (preview_clear_before_date.sql) first. This script runs as one step (all or nothing) and stops if a table exists
-- that it has not been told about.

begin;

create temp table _cut (ts timestamptz not null) on commit drop;
insert into _cut values (timestamptz '2026-12-29 00:00:00+00');   -- <<< the cut-off: before this moment is deleted

do $$
declare unlisted text;
begin
  select string_agg(table_name, ', ') into unlisted
  from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
    and table_name <> all (array['account_requests', 'audit_log', 'booking_ratings', 'bookings', 'cash_transfers', 'closed_periods', 'customer_notes', 'customers', 'discount_codes', 'discount_redemptions', 'email_deliveries', 'expenses', 'gl_journal_lines', 'gl_journals', 'notifications', 'payment_attempts', 'payments', 'porter_payouts', 'rate_limits', 'reporting_baselines', 'shift_reports', 'sms_deliveries', 'supervisor_commission_payouts', 'app_secrets', 'app_settings', 'gl_accounts', 'lounges', 'porter_logins', 'porters', 'profiles', 'role_permissions', 'service_packages', 'shift_roster_members', 'shift_rosters', 'staff_role_assignments', 'staff_roles', 'supervisor_directory']);
  if unlisted is not null then
    raise exception 'Stopped: these tables are not in the clean-up list, so nothing was deleted: %', unlisted;
  end if;
  if (select ts from _cut) > now() then
    raise exception 'Stopped: the cut-off is in the future, so nothing was deleted.';
  end if;
end $$;

-- The history triggers would copy every deleted row into the System logs, and the log refuses deletes. They are switched off for this
-- step only and switched back on at the end (the foreign-key checks stay on).
alter table public.account_requests disable trigger user;
alter table public.audit_log disable trigger user;
alter table public.booking_ratings disable trigger user;
alter table public.bookings disable trigger user;
alter table public.cash_transfers disable trigger user;
alter table public.closed_periods disable trigger user;
alter table public.customer_notes disable trigger user;
alter table public.customers disable trigger user;
alter table public.discount_codes disable trigger user;
alter table public.discount_redemptions disable trigger user;
alter table public.email_deliveries disable trigger user;
alter table public.expenses disable trigger user;
alter table public.gl_journal_lines disable trigger user;
alter table public.gl_journals disable trigger user;
alter table public.notifications disable trigger user;
alter table public.payment_attempts disable trigger user;
alter table public.payments disable trigger user;
alter table public.porter_payouts disable trigger user;
alter table public.reporting_baselines disable trigger user;
alter table public.shift_reports disable trigger user;
alter table public.sms_deliveries disable trigger user;
alter table public.supervisor_commission_payouts disable trigger user;

create temp table _old_bookings on commit drop as
  select id, reference from public.bookings where created_date < (select ts from _cut);

-- Passengers who only appear in deleted bookings (a passenger linked to a sign-in is always kept).
create temp table _old_customers on commit drop as
  select c.id from public.customers c
  where c.created_date < (select ts from _cut) and c.user_id is null
    and not exists (select 1 from public.bookings b where b.customer_id = c.id and b.id not in (select id from _old_bookings));

delete from public.gl_journal_lines where journal_id in (select id from public.gl_journals where created_date < (select ts from _cut));
delete from public.gl_journals where created_date < (select ts from _cut);
delete from public.payment_attempts where created_date < (select ts from _cut) or booking_id in (select id from _old_bookings);
delete from public.payments where created_date < (select ts from _cut) or booking_id in (select id::text from _old_bookings);
delete from public.booking_ratings where created_date < (select ts from _cut) or booking_id in (select id::text from _old_bookings);
delete from public.discount_redemptions where created_date < (select ts from _cut) or booking_id in (select id::text from _old_bookings);
delete from public.bookings where id in (select id from _old_bookings);
delete from public.customer_notes where created_date < (select ts from _cut) or customer_id in (select id from _old_customers);
delete from public.customers where id in (select id from _old_customers);
delete from public.notifications where created_date < (select ts from _cut);
delete from public.email_deliveries where created_date < (select ts from _cut);
delete from public.sms_deliveries where created_date < (select ts from _cut);
delete from public.expenses where created_date < (select ts from _cut);
delete from public.cash_transfers where created_date < (select ts from _cut);
delete from public.shift_reports where created_date < (select ts from _cut);
delete from public.porter_payouts where created_date < (select ts from _cut);
delete from public.supervisor_commission_payouts where created_date < (select ts from _cut);
delete from public.reporting_baselines where created_date < (select ts from _cut);
delete from public.account_requests where created_date < (select ts from _cut);
delete from public.closed_periods where month < date_trunc('month', (select ts from _cut))::date;
delete from public.rate_limits;
delete from public.audit_log where at < (select ts from _cut);

-- Discount codes stay, but their "times used" must not count the deleted redemptions.
update public.discount_codes d set
  redemption_count = coalesce((select count(*) from public.discount_redemptions r where r.discount_code_id = d.id::text and r.released_at is null), 0),
  total_discount_granted = coalesce((select sum(r.discount_amount) from public.discount_redemptions r where r.discount_code_id = d.id::text and r.released_at is null), 0);

alter table public.account_requests enable trigger user;
alter table public.audit_log enable trigger user;
alter table public.booking_ratings enable trigger user;
alter table public.bookings enable trigger user;
alter table public.cash_transfers enable trigger user;
alter table public.closed_periods enable trigger user;
alter table public.customer_notes enable trigger user;
alter table public.customers enable trigger user;
alter table public.discount_codes enable trigger user;
alter table public.discount_redemptions enable trigger user;
alter table public.email_deliveries enable trigger user;
alter table public.expenses enable trigger user;
alter table public.gl_journal_lines enable trigger user;
alter table public.gl_journals enable trigger user;
alter table public.notifications enable trigger user;
alter table public.payment_attempts enable trigger user;
alter table public.payments enable trigger user;
alter table public.porter_payouts enable trigger user;
alter table public.reporting_baselines enable trigger user;
alter table public.shift_reports enable trigger user;
alter table public.sms_deliveries enable trigger user;
alter table public.supervisor_commission_payouts enable trigger user;

insert into public.audit_log (actor_role, action, table_name, after)
values ('sql_editor', 'DATA_CLEARED', '*', jsonb_build_object('note', 'Data created before the cut-off was cleared; user accounts, rosters, porters and settings kept.', 'before', (select ts from _cut)));

commit;

-- What is left (all of it created on or after the cut-off, apart from the set-up tables):
select 'LEFT' as what, t as table_name, n as rows, oldest from (
  select 'bookings' as t, count(*) as n, min(created_date) as oldest from public.bookings
  union all select 'payments', count(*), min(created_date) from public.payments
  union all select 'customers', count(*), min(created_date) from public.customers
  union all select 'expenses', count(*), min(created_date) from public.expenses
  union all select 'shift_reports', count(*), min(created_date) from public.shift_reports
  union all select 'porter_payouts', count(*), min(created_date) from public.porter_payouts
  union all select 'gl_journals', count(*), min(created_date) from public.gl_journals
  union all select 'notifications', count(*), min(created_date) from public.notifications
  union all select 'audit_log', count(*), min(at) from public.audit_log
  union all select 'KEPT: profiles (user accounts)', count(*), null from public.profiles
  union all select 'KEPT: porters', count(*), null from public.porters
  union all select 'KEPT: supervisor_directory', count(*), null from public.supervisor_directory
) k order by 2;
