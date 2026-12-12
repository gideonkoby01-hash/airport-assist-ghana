-- Booking references (also the invoice numbers) that keep counting. Run after the migrations.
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

set local role service_role;
select pg_temp.check_that('the first reference is the date and 001', public.next_booking_reference() = 'AAG-' || to_char(now() at time zone 'utc', 'YYMMDD') || '-001');
select pg_temp.check_that('the next ends in 002', public.next_booking_reference() like '%-002');
select pg_temp.check_that('and 003', public.next_booking_reference() like '%-003');
reset role;
-- the number does not start again on a new day: only the date part changes
select setval('public.booking_reference_seq', 16);
set local role service_role;
select pg_temp.check_that('after 016 comes 017, whatever the day', public.next_booking_reference() like '%-017');
reset role;
select setval('public.booking_reference_seq', 999);
set local role service_role;
select pg_temp.check_that('numbers past 999 simply get longer', public.next_booking_reference() like '%-1000');
reset role;

set local role authenticated;
select pg_temp.raises('signed-in users cannot take reference numbers', $$select public.next_booking_reference()$$, '42501');
reset role;
set local role anon;
select pg_temp.raises('visitors cannot take reference numbers', $$select public.next_booking_reference()$$, '42501');
reset role;
rollback;
