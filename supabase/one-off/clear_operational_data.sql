-- CLEAR ALL OPERATIONAL DATA. THIS CANNOT BE UNDONE.
-- Deletes every booking, payment, receipt, report, expense, ledger entry, notification, message log, customer record,
-- discount code, access request and the audit log, and starts the booking reference count again at AAG-001. KEEPS: user accounts and sign-ins, staff roles and permissions, the
-- supervisor directory, shift rosters, the porter register and porter logins, settings and saved keys, services, lounges
-- and the chart of accounts (the system needs those to run).
-- Safe against mistakes: it runs as one step (all or nothing) and stops if a table exists that it has not been told about.

begin;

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
end $$;

truncate table
  public.account_requests,
  public.audit_log,
  public.booking_ratings,
  public.bookings,
  public.cash_transfers,
  public.closed_periods,
  public.customer_notes,
  public.customers,
  public.discount_codes,
  public.discount_redemptions,
  public.email_deliveries,
  public.expenses,
  public.gl_journal_lines,
  public.gl_journals,
  public.notifications,
  public.payment_attempts,
  public.payments,
  public.porter_payouts,
  public.rate_limits,
  public.reporting_baselines,
  public.shift_reports,
  public.sms_deliveries,
  public.supervisor_commission_payouts;

-- the next booking is AAG-001 again
alter sequence public.booking_reference_seq restart with 1;

insert into public.audit_log (actor_role, action, table_name, after)
values ('sql_editor', 'DATA_CLEARED', '*', jsonb_build_object('note', 'All operational data cleared; user accounts, rosters and porters kept.', 'cleared', array['account_requests', 'audit_log', 'booking_ratings', 'bookings', 'cash_transfers', 'closed_periods', 'customer_notes', 'customers', 'discount_codes', 'discount_redemptions', 'email_deliveries', 'expenses', 'gl_journal_lines', 'gl_journals', 'notifications', 'payment_attempts', 'payments', 'porter_payouts', 'rate_limits', 'reporting_baselines', 'shift_reports', 'sms_deliveries', 'supervisor_commission_payouts']));

commit;

-- What is left:
select 'KEPT' as what, table_name, rows from (
  select 'app_secrets' as table_name, count(*) as rows from public.app_secrets
  union all select 'app_settings' as table_name, count(*) as rows from public.app_settings
  union all select 'gl_accounts' as table_name, count(*) as rows from public.gl_accounts
  union all select 'lounges' as table_name, count(*) as rows from public.lounges
  union all select 'porter_logins' as table_name, count(*) as rows from public.porter_logins
  union all select 'porters' as table_name, count(*) as rows from public.porters
  union all select 'profiles' as table_name, count(*) as rows from public.profiles
  union all select 'role_permissions' as table_name, count(*) as rows from public.role_permissions
  union all select 'service_packages' as table_name, count(*) as rows from public.service_packages
  union all select 'shift_roster_members' as table_name, count(*) as rows from public.shift_roster_members
  union all select 'shift_rosters' as table_name, count(*) as rows from public.shift_rosters
  union all select 'staff_role_assignments' as table_name, count(*) as rows from public.staff_role_assignments
  union all select 'staff_roles' as table_name, count(*) as rows from public.staff_roles
  union all select 'supervisor_directory' as table_name, count(*) as rows from public.supervisor_directory
) k order by 2;
