-- ADD THE MISSING PAYMENT RECORDS FOR BOOKINGS MARKED PAID AFTER THE ACCOUNTS ERASE.
-- mark_old_bookings_paid.sql set those bookings to paid but added no payments, so Accounts ("Money received", cash book, profit
-- and loss) did not see the money. This adds ONE payment per such booking: the amount collected, dated when the booking was made,
-- by the method already on the booking (cash when none), recorded under the booking's own supervisor. Supervisor commissions are NOT
-- recalculated (the payment history triggers are switched off while it runs). Only bookings that are paid, made before the erase
-- (30 Dec 2026, 15:58 UTC), not cancelled or no-show, and with no payment yet. Safe to run more than once.
begin;

alter table public.payments disable trigger user;

insert into public.payments (created_date, updated_date, created_by_id, booking_id, booking_reference, amount, method, balance_after,
                             recorded_by_id, recorded_by_name, recorded_at, entry_type, provider_fee)
select b.created_date, b.created_date, b.created_by_id, b.id::text, b.reference, b.amount_collected,
       coalesce(b.payment_method, 'cash'),
       0,
       coalesce(b.created_by_id, b.assigned_supervisor_id, 'sql_editor'),
       coalesce(b.assigned_supervisor_name, 'Entered afterwards'),
       to_char(b.created_date at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       'payment', 0
from public.bookings b
where b.created_date < timestamptz '2026-12-30 15:58:29+00'
  and b.status not in ('cancelled', 'no_show')
  and b.payment_status = 'paid'
  and b.amount_collected > 0
  and not exists (select 1 from public.payments p where p.booking_id = b.id::text);

alter table public.payments enable trigger user;

commit;

select 'PAYMENTS NOW' as what, count(*) as payments, coalesce(sum(amount), 0) as money_received,
       count(*) filter (where created_date < timestamptz '2026-12-30 15:58:29+00') as added_for_old_bookings
from public.payments where entry_type = 'payment';
