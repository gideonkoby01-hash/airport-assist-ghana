-- "Online booking" as a payment method: recorded on the booking and the ledger, sits with the bank in the books, is not counted as cash
-- in a shift report, and unknown methods are still refused. Run after the migrations.
begin;
create function pg_temp.check_that(label text, ok boolean) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAIL %', label; end if;
  raise notice 'ok   %', label;
end $$;
create function pg_temp.raises(label text, stmt text, expected text) returns void language plpgsql as $$
begin
  begin execute stmt;
  exception when others then
    if sqlerrm like expected || '%' or sqlstate = expected then raise notice 'ok   % (%)', label, sqlerrm; return; end if;
    raise exception 'FAIL %: wrong error: % (%)', label, sqlerrm, sqlstate;
  end;
  raise exception 'FAIL %: no error raised', label;
end $$;

insert into public.bookings (reference, package_code, package_name, price_per_passenger, num_passengers, original_total, total_value, flight_type,
  booking_channel, flight_date, status, passengers, contact, assigned_supervisor_id, assigned_supervisor_name, is_quick_sale) values
 ('O-1', 'full_arrival', 'Full Arrival Assist', 700, 1, 700, 700, 'arrival', 'walk_in', to_char(current_date, 'YYYY-MM-DD'), 'confirmed', '[{"name":"Online Payer"}]', '0246000001', 'sup-online', 'Sam One', true);

select public.record_payment_internal((select id from public.bookings where reference = 'O-1'), 300, 'online', 'sup-online', 'Sam One', null, null, 0);
select pg_temp.check_that('an online payment is recorded on the booking',
  (select payment_method = 'online' and amount_collected = 300 and payment_status = 'partially_paid' from public.bookings where reference = 'O-1'));
select pg_temp.check_that('and in the payment ledger', (select count(*) = 1 from public.payments where booking_reference = 'O-1' and method = 'online' and amount = 300));
select pg_temp.check_that('online money sits with the bank in the books', (select public.gl_money_account('online') = '1030'));
select pg_temp.check_that('the other methods keep their accounts',
  (select public.gl_money_account('cash') = '1000' and public.gl_money_account('mobile_money') = '1010' and public.gl_money_account('card') = '1020' and public.gl_money_account('corporate_account') = '1100'));
select pg_temp.raises('an unknown method is still refused',
  $q$select public.record_payment_internal((select id from public.bookings where reference = 'O-1'), 10, 'bitcoin', 'sup-online', 'Sam One', null, null, 0)$q$, 'P0001');

-- a refund can be paid back online too
select pg_temp.check_that('shift report: online money is reported as online, not cash',
  (select bool_or(e ->> 'payment_method' = 'online') and not bool_or(e ->> 'payment_method' = 'cash')
   from (select jsonb_array_elements(public.build_shift_report('sup-online', d, s) -> 'meet_assist_entries') as e
         from (values ((current_timestamp at time zone 'utc')::date), ((current_timestamp at time zone 'utc')::date - 1)) as dd(d)
         cross join (values ('morning'), ('night')) as ss(s)) x));
select pg_temp.check_that('shift report: expected cash does not include online money',
  (select coalesce(max((public.build_shift_report('sup-online', d, s) ->> 'cash_expected')::numeric), 0) = 0
   from (values ((current_timestamp at time zone 'utc')::date), ((current_timestamp at time zone 'utc')::date - 1)) as dd(d)
   cross join (values ('morning'), ('night')) as ss(s)));
rollback;
