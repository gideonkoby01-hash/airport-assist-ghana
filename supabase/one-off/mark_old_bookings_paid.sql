-- MARK THE BOOKINGS MADE BEFORE THE ACCOUNTS ERASE AS PAID, WITHOUT PAYMENT RECORDS.
-- The accounts erase (30 Dec 2026, 15:58 UTC) reset every booking to unpaid. This puts the bookings made before it back to "paid":
-- the whole price collected, nothing outstanding. It adds NO payment records, so the accounts stay empty and the integrity check will
-- list these bookings as collected-without-payments. Skipped: cancelled and no-show bookings, bookings that already have a payment,
-- and anything made after the erase. Supervisor commissions are not restored.
-- Safe to run more than once.
begin;

update public.bookings b set
  amount_collected = coalesce(b.total_value, 0),
  outstanding_balance = 0,
  payment_status = 'paid'
where b.created_date < timestamptz '2026-12-30 15:58:29+00'
  and b.status not in ('cancelled', 'no_show')
  and not exists (select 1 from public.payments p where p.booking_id = b.id::text);

commit;

select 'MARKED PAID' as what, count(*) as bookings, coalesce(sum(amount_collected), 0) as total_marked
from public.bookings
where created_date < timestamptz '2026-12-30 15:58:29+00' and status not in ('cancelled', 'no_show') and payment_status = 'paid';
