-- PREVIEW ONLY: changes nothing. Shows what the clean-up would delete and what it would keep.
-- Run this first. The numbers on the left are about to be deleted for good.

select 'WILL BE DELETED' as what, table_name, rows from (
  select 'account_requests' as table_name, count(*) as rows from public.account_requests
  union all select 'audit_log' as table_name, count(*) as rows from public.audit_log
  union all select 'booking_ratings' as table_name, count(*) as rows from public.booking_ratings
  union all select 'bookings' as table_name, count(*) as rows from public.bookings
  union all select 'cash_transfers' as table_name, count(*) as rows from public.cash_transfers
  union all select 'closed_periods' as table_name, count(*) as rows from public.closed_periods
  union all select 'customer_notes' as table_name, count(*) as rows from public.customer_notes
  union all select 'customers' as table_name, count(*) as rows from public.customers
  union all select 'discount_codes' as table_name, count(*) as rows from public.discount_codes
  union all select 'discount_redemptions' as table_name, count(*) as rows from public.discount_redemptions
  union all select 'email_deliveries' as table_name, count(*) as rows from public.email_deliveries
  union all select 'expenses' as table_name, count(*) as rows from public.expenses
  union all select 'gl_journal_lines' as table_name, count(*) as rows from public.gl_journal_lines
  union all select 'gl_journals' as table_name, count(*) as rows from public.gl_journals
  union all select 'notifications' as table_name, count(*) as rows from public.notifications
  union all select 'payment_attempts' as table_name, count(*) as rows from public.payment_attempts
  union all select 'payments' as table_name, count(*) as rows from public.payments
  union all select 'porter_payouts' as table_name, count(*) as rows from public.porter_payouts
  union all select 'rate_limits' as table_name, count(*) as rows from public.rate_limits
  union all select 'reporting_baselines' as table_name, count(*) as rows from public.reporting_baselines
  union all select 'shift_reports' as table_name, count(*) as rows from public.shift_reports
  union all select 'sms_deliveries' as table_name, count(*) as rows from public.sms_deliveries
  union all select 'supervisor_commission_payouts' as table_name, count(*) as rows from public.supervisor_commission_payouts
) d where rows > 0
union all
select 'WILL BE KEPT', table_name, rows from (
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
) k
order by 1, 2;
