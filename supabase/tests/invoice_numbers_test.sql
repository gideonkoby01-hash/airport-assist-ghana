-- Invoice numbers. Run after the migrations.
begin;
create function pg_temp.check_that(label text, ok boolean) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAIL %', label; end if;
  raise notice 'ok   %', label;
end $$;
create function pg_temp.raises(label text, stmt text, expected text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlerrm like expected || '%' or sqlstate = expected then raise notice 'ok   % (%)', label, sqlerrm; return; end if;
    raise exception 'FAIL %: wrong error: % (%)', label, sqlerrm, sqlstate;
  end;
  raise exception 'FAIL %: no error raised', label;
end $$;

insert into public.bookings (reference, package_code, num_passengers, total_value, flight_type, booking_channel, flight_date) values
  ('INV-A', 'full_arrival', 1, 1, 'arrival', 'walk_in', to_char(current_date, 'YYYY-MM-DD')),
  ('INV-B', 'full_arrival', 1, 1, 'arrival', 'walk_in', to_char(current_date, 'YYYY-MM-DD')),
  ('INV-C', 'full_arrival', 1, 1, 'arrival', 'walk_in', to_char(current_date, 'YYYY-MM-DD'));

set local role service_role;
select pg_temp.check_that('the first invoice is AAG-001', public.assign_invoice_number((select id from public.bookings where reference = 'INV-A')) = 'AAG-001');
select pg_temp.check_that('the next is AAG-002', public.assign_invoice_number((select id from public.bookings where reference = 'INV-B')) = 'AAG-002');
select pg_temp.check_that('asking again gives the same number, and uses no new one', public.assign_invoice_number((select id from public.bookings where reference = 'INV-A')) = 'AAG-001');
select pg_temp.check_that('the number after that is AAG-003', public.assign_invoice_number((select id from public.bookings where reference = 'INV-C')) = 'AAG-003');
select pg_temp.check_that('the number is saved on the booking', (select invoice_number from public.bookings where reference = 'INV-B') = 'AAG-002');
reset role;

set local role authenticated;
select pg_temp.raises('signed-in users cannot hand out invoice numbers', $$select public.assign_invoice_number(gen_random_uuid())$$, '42501');
reset role;
set local role anon;
select pg_temp.raises('visitors cannot hand out invoice numbers', $$select public.assign_invoice_number(gen_random_uuid())$$, '42501');
reset role;
rollback;
