-- The shift report lists every sale made in the shift and the other things a manager checks. Run after the migrations.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d7', 'srs1@example.com'),
  ('00000000-0000-0000-0000-0000000000d8', 'srs2@example.com');
update public.profiles set role = 'supervisor' where email like 'srs%@example.com';

create function pg_temp.check_that(label text, ok boolean) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAIL %', label; end if;
  raise notice 'ok   %', label;
end $$;

set local role service_role;
insert into public.service_packages (code, name, price, flight_type, includes_lounge) values
  ('full_arrival', 'Full Arrival Assist', 700, 'arrival', true),
  ('full_departure', 'Full Departure Assist', 850, 'departure', true),
  ('porter_only', 'Porter Service Only', 100, 'both', false)
on conflict (code) do nothing;

-- sold and paid in the shift
select public.create_quick_sale('00000000-0000-0000-0000-0000000000d7', 'Dee', 'SR-A', 'porter_only', 1, null, 'Ama Porterpax', '0241110001', null, null, 'cash', 'Yaw', 1, 30);
select public.create_quick_sale('00000000-0000-0000-0000-0000000000d7', 'Dee', 'SR-B', 'full_arrival', 1, null, 'Kofi Arrival', '0241110002', null, null, 'mobile_money', 'Yaw', 1, 30);
-- sold earlier, but paid (collected) in this shift
select public.create_quick_sale('00000000-0000-0000-0000-0000000000d7', 'Dee', 'SR-E', 'full_departure', 1, null, 'Early Booker', '0241110003', null, null, 'cash', 'Kojo', 1, 30);
update public.bookings set created_date = now() - interval '3 days' where reference = 'SR-E';
-- sold in the shift, nothing paid yet; and one cancelled
insert into public.bookings (reference, package_code, package_name, price_per_passenger, num_passengers, original_total, total_value, outstanding_balance,
  payment_status, flight_type, booking_channel, flight_date, status, passengers, contact, assigned_supervisor_id, assigned_supervisor_name, is_quick_sale) values
 ('SR-U', 'full_arrival', 'Full Arrival Assist', 500, 1, 500, 500, 500, 'unpaid', 'arrival', 'walk_in', to_char(current_date, 'YYYY-MM-DD'), 'confirmed', '[{"name":"Will Pay Later"}]', '0241110004',
  '00000000-0000-0000-0000-0000000000d7', 'Dee', false),
 ('SR-C', 'porter_only', 'Porter Service Only', 100, 1, 100, 100, 0, 'unpaid', 'arrival', 'walk_in', to_char(current_date, 'YYYY-MM-DD'), 'cancelled', '[{"name":"Cancelled Person"}]', '0241110005',
  '00000000-0000-0000-0000-0000000000d7', 'Dee', false);
-- a cash refund this supervisor paid back in the shift
select public.record_adjustment((select id from public.bookings where reference = 'SR-A'), 'refund', 50, 'cash', 'Service shortened', '00000000-0000-0000-0000-0000000000d7', 'Dee');
-- another supervisor's sale must not appear
select public.create_quick_sale('00000000-0000-0000-0000-0000000000d8', 'Eve', 'SR-X', 'porter_only', 1, null, null, null, null, null, 'cash', 'Yaw', 1, 30);

create temp table cur as
  select case when extract(hour from now() at time zone 'utc') < 6 then current_date - 1 else current_date end as period,
         case when extract(hour from now() at time zone 'utc') between 6 and 17 then 'morning' else 'night' end as shift;
grant select on cur to service_role;
create temp table rep as select public.build_shift_report('00000000-0000-0000-0000-0000000000d7', (select period from cur), (select shift from cur)) as r;
grant select on rep to service_role;

select pg_temp.check_that('every sale in the shift is listed, including unpaid and cancelled ones, and the earlier sale paid in the shift',
  (select jsonb_array_length(r -> 'sales_entries') = 5
      and (select array_agg(e ->> 'reference' order by e ->> 'reference') from jsonb_array_elements(r -> 'sales_entries') e) = array['SR-A','SR-B','SR-C','SR-E','SR-U']
   from rep));
select pg_temp.check_that('another supervisor''s sale is not in it', (select not (r -> 'sales_entries' @> '[{"reference":"SR-X"}]') from rep));
select pg_temp.check_that('each line carries the time of sale, who, what and how much',
  (select r -> 'sales_entries' @> '[{"reference":"SR-B","passenger_name":"Kofi Arrival","phone":"0241110002","service":"Full Arrival Assist","total":700,"paid_this_shift":700,"balance":0,"payment_method":"mobile_money","status":"completed","sold_in_shift":true}]'
      and (select bool_and((e ->> 'sold_at') is not null) from jsonb_array_elements(r -> 'sales_entries') e)
   from rep));
select pg_temp.check_that('an earlier sale paid in this shift is marked as not sold in it',
  (select r -> 'sales_entries' @> '[{"reference":"SR-E","sold_in_shift":false,"paid_this_shift":850}]' from rep));
select pg_temp.check_that('sales count and value cover this shift''s live sales only (not cancelled, not earlier ones)',
  (select (r ->> 'sales_count')::int = 3 and (r ->> 'sales_total')::numeric = 1300 and (r ->> 'cancelled_sales')::int = 1 from rep));
select pg_temp.check_that('what is still owed on the shift''s sales is reported (the unpaid sale, plus the balance a refund reopened)',
  (select r -> 'sales_entries' @> '[{"reference":"SR-U","balance":500}]'
      and (r ->> 'total_outstanding')::numeric = (select sum((e ->> 'balance')::numeric) from jsonb_array_elements(r -> 'sales_entries') e
                                                    where (e ->> 'sold_in_shift')::boolean and e ->> 'status' not in ('cancelled', 'no_show'))
      and (r ->> 'total_outstanding')::numeric >= 500
   from rep));
select pg_temp.check_that('the refund is reported', (select (r ->> 'refunds_total')::numeric = 50 and r -> 'refund_entries' @> '[{"reference":"SR-A","amount":50,"method":"cash"}]' from rep));
select pg_temp.check_that('expected cash is cash taken less cash refunded (100 + 850 - 50)', (select (r ->> 'cash_expected')::numeric = 900 from rep));
select pg_temp.check_that('money taken is unchanged by the new lines (100 + 700 + 850)', (select (r ->> 'grand_total_paid')::numeric = 1650 from rep));

select public.create_shift_report('00000000-0000-0000-0000-0000000000d7', 'Dee', (select period from cur), (select shift from cur), 900, 'All good');
select pg_temp.check_that('the filed report keeps every sale and the extra figures',
  (select jsonb_array_length(sales_entries) = 5 and sales_count = 3 and sales_total = 1300 and total_outstanding >= 500 and refunds_total = 50
          and cancelled_sales = 1 and cash_expected = 900 and cash_variance = 0 and jsonb_array_length(refund_entries) = 1
   from public.shift_reports where supervisor_id = '00000000-0000-0000-0000-0000000000d7'));
rollback;
