-- Booking references that count up through the day: AAG-261212-001, AAG-261212-002, ... (the date, then the number of the booking that day).
-- Each new day starts again at 001. Safe to run more than once. Until this is run, new bookings keep getting a random-ending reference.

create table if not exists public.booking_reference_counters (
  day text primary key,          -- YYMMDD, Ghana time (which is UTC)
  last_number integer not null default 0
);
alter table public.booking_reference_counters enable row level security;
revoke all on public.booking_reference_counters from anon, authenticated;
grant all on public.booking_reference_counters to service_role;

-- The next reference. Two bookings made at the same moment never get the same number: the counter row is locked while it is bumped.
create or replace function public.next_booking_reference() returns text
language plpgsql security definer set search_path = public as $$
declare
  d text := to_char(now() at time zone 'utc', 'YYMMDD');
  n integer;
begin
  insert into public.booking_reference_counters (day, last_number) values (d, 1)
  on conflict (day) do update set last_number = public.booking_reference_counters.last_number + 1
  returning last_number into n;
  delete from public.booking_reference_counters where day < to_char(now() at time zone 'utc' - interval '7 days', 'YYMMDD');
  return 'AAG-' || d || '-' || lpad(n::text, 3, '0');
end $$;

revoke execute on function public.next_booking_reference() from public, anon, authenticated;
grant execute on function public.next_booking_reference() to service_role;
