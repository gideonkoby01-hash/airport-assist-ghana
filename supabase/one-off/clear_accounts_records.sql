-- ERASE ALL ACCOUNTS RECORDS, INCLUDING PAYMENTS. THIS CANNOT BE UNDONE.
-- Deletes every payment, refund and write-off (and the online payment attempts), expense, bank transfer, manual ledger entry, closed
-- month, porter payout and supervisor commission payout, whatever its date. Bookings stay but go back to unpaid: nothing collected, the
-- full price outstanding (a cancelled or no-show booking owes nothing), and the supervisor commission that a payment had earned is
-- removed (a commission an admin locked by hand is kept). Because passengers' balances and the accounts both start from zero, they
-- agree with each other.
-- NOT touched: bookings themselves, passengers, shift reports, user accounts, rosters, porters, supervisors, settings, services,
-- lounges, discount codes and the chart of accounts. Porter earnings come from completed bookings, so they show as owed again.
-- Runs as one step (all or nothing).

begin;

alter table public.bookings disable trigger user;
alter table public.payments disable trigger user;
alter table public.payment_attempts disable trigger user;
alter table public.expenses disable trigger user;
alter table public.cash_transfers disable trigger user;
alter table public.gl_journal_lines disable trigger user;
alter table public.gl_journals disable trigger user;
alter table public.closed_periods disable trigger user;
alter table public.porter_payouts disable trigger user;
alter table public.supervisor_commission_payouts disable trigger user;

delete from public.gl_journal_lines;
delete from public.gl_journals;
delete from public.payment_attempts;
delete from public.payments;
delete from public.expenses;
delete from public.cash_transfers;
delete from public.closed_periods;
delete from public.porter_payouts;
delete from public.supervisor_commission_payouts;

update public.bookings set
  amount_collected = 0,
  outstanding_balance = case when status in ('cancelled', 'no_show') then 0 else coalesce(total_value, 0) end,
  payment_status = 'unpaid',
  supervisor_commission = case when supervisor_commission_locked then supervisor_commission else 0 end,
  supervisor_commission_at = case when supervisor_commission_locked then supervisor_commission_at else null end,
  supervisor_commission_by = case when supervisor_commission_locked then supervisor_commission_by else null end;

alter table public.bookings enable trigger user;
alter table public.payments enable trigger user;
alter table public.payment_attempts enable trigger user;
alter table public.expenses enable trigger user;
alter table public.cash_transfers enable trigger user;
alter table public.gl_journal_lines enable trigger user;
alter table public.gl_journals enable trigger user;
alter table public.closed_periods enable trigger user;
alter table public.porter_payouts enable trigger user;
alter table public.supervisor_commission_payouts enable trigger user;

insert into public.audit_log (actor_role, action, table_name, after)
values ('sql_editor', 'DATA_CLEARED', 'accounts', jsonb_build_object('note', 'All accounts records and payments erased; bookings reset to unpaid.'));

commit;

-- What is left:
select 'LEFT' as what, t as table_name, n as rows from (
  select 'payments' as t, count(*) as n from public.payments
  union all select 'expenses', count(*) from public.expenses
  union all select 'cash_transfers', count(*) from public.cash_transfers
  union all select 'gl_journals', count(*) from public.gl_journals
  union all select 'closed_periods', count(*) from public.closed_periods
  union all select 'porter_payouts', count(*) from public.porter_payouts
  union all select 'supervisor_commission_payouts', count(*) from public.supervisor_commission_payouts
  union all select 'bookings (kept)', count(*) from public.bookings
  union all select 'bookings still showing money collected', count(*) from public.bookings where amount_collected <> 0
  union all select 'KEPT: shift_reports', count(*) from public.shift_reports
  union all select 'KEPT: profiles (user accounts)', count(*) from public.profiles
) k order by 2;
