-- Booking references (which are also the invoice numbers) that keep counting: AAG-261211-001, AAG-261211-002, ...
-- The first part is the day's date; the number at the end keeps going up from one booking to the next and does NOT start again
-- on a new day, so the day after AAG-261211-017 comes AAG-261212-018. Safe to run more than once.
-- Until this is run, new bookings keep getting a random-ending reference and nothing breaks.

create sequence if not exists public.booking_reference_seq start 1;

-- The next reference. Two bookings made at the same moment never get the same number.
create or replace function public.next_booking_reference() returns text
language plpgsql security definer set search_path = public as $$
declare
  n bigint := nextval('public.booking_reference_seq');
begin
  -- Three digits (001) until 999, then as many as the number needs (lpad alone would cut 1000 down to 100).
  return 'AAG-' || to_char(now() at time zone 'utc', 'YYMMDD') || '-' || case when n < 1000 then lpad(n::text, 3, '0') else n::text end;
end $$;

revoke execute on function public.next_booking_reference() from public, anon, authenticated;
grant execute on function public.next_booking_reference() to service_role;
