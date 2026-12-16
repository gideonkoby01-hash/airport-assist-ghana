-- A supervisor's own daily numbers. Run after the migrations.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'sup-ms@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'sup2-ms@example.com'),
  ('00000000-0000-0000-0000-0000000000a3', 'pass-ms@example.com');
update public.profiles set role = 'supervisor', full_name = 'Sam' where email = 'sup-ms@example.com';
update public.profiles set role = 'supervisor', full_name = 'Sue' where email = 'sup2-ms@example.com';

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
create function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, true);
  perform set_config('request.jwt.claims', json_build_object('aal', 'aal2')::text, true);
  set local role authenticated;
end $$;

set local role service_role;
insert into public.service_packages (code, name, price, flight_type, includes_lounge) values
  ('full_arrival', 'Full Arrival Assist', 700, 'arrival', true),
  ('porter_only', 'Porter Service Only', 100, 'both', false)
on conflict (code) do nothing;
-- Sam sells 2 passengers on a meet and assist and 1 on a porter sale; Sue sells 1 meet and assist
select public.create_quick_sale('00000000-0000-0000-0000-0000000000a1', 'Sam', 'MS-1', 'full_arrival', 2, null, 'Ama', '', null, null, 'cash', 'Kojo', 1, 30);
select public.create_quick_sale('00000000-0000-0000-0000-0000000000a1', 'Sam', 'MS-2', 'porter_only', 1, null, null, '', null, null, 'cash', 'Yaw', 1, 30);
select public.create_quick_sale('00000000-0000-0000-0000-0000000000a2', 'Sue', 'MS-3', 'full_arrival', 1, null, 'Kwame', '', null, null, 'cash', 'Kojo', 1, 30);
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check_that('Sam sold to 3 passengers in 2 sales today', (select passengers_sold = 3 and sales = 2 from public.supervisor_my_stats(current_date - 2, current_date) where day = current_date));
select pg_temp.check_that('one meet and assist served (the porter sale is not one)', (select meet_assist_served = 1 from public.supervisor_my_stats(current_date, current_date)));
select pg_temp.check_that('commission for the one meet and assist only, and nobody else''s', (select commission > 0 and commission_count = 1 from public.supervisor_my_stats(current_date, current_date)));
select pg_temp.check_that('days with nothing are listed as zeros', (select count(*) = 3 and sum(passengers_sold) = 3 from public.supervisor_my_stats(current_date - 2, current_date)));
select pg_temp.check_that('the days before are empty', (select passengers_sold = 0 and commission = 0 from public.supervisor_my_stats(current_date - 2, current_date) where day = current_date - 2));
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check_that('Sue sees only her own sale', (select passengers_sold = 1 and sales = 1 and meet_assist_served = 1 from public.supervisor_my_stats(current_date, current_date)));
reset role;

-- a payment by Sam on Sue's booking is not a sale by Sam (it is not the first payment)
set local role service_role;
insert into public.payments (booking_id, booking_reference, amount, method, balance_after, recorded_by_id, created_date)
select id::text, reference, 50, 'cash', 0, '00000000-0000-0000-0000-0000000000a1', now() + interval '1 minute' from public.bookings where reference = 'MS-3';
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check_that('a later payment on someone else''s sale does not count as selling it', (select passengers_sold = 3 and sales = 2 from public.supervisor_my_stats(current_date, current_date)));
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.raises('a passenger-role account is refused', $$select * from public.supervisor_my_stats(current_date, current_date)$$, '42501');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.raises('a backwards range is refused', $$select * from public.supervisor_my_stats(current_date, current_date - 1)$$, 'invalid_range');
select pg_temp.raises('a very long range is refused', $$select * from public.supervisor_my_stats(current_date - 500, current_date)$$, 'range_too_long');
reset role;
set local role anon;
select pg_temp.raises('visitors cannot call it', $$select * from public.supervisor_my_stats(current_date, current_date)$$, '42501');
reset role;
rollback;
