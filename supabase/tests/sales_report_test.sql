-- Sales tracking: admin and management see every sale with its seller; totals and breakdowns cover all matching sales; filters work;
-- nobody else may call it. Run after the migrations.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'adm-sr@example.com'),
  ('00000000-0000-0000-0000-0000000000e2', 'mgr-sr@example.com'),
  ('00000000-0000-0000-0000-0000000000e3', 'sup1-sr@example.com'),
  ('00000000-0000-0000-0000-0000000000e4', 'sup2-sr@example.com');
update public.profiles set role = 'admin', full_name = 'Ada Admin' where email = 'adm-sr@example.com';
update public.profiles set role = 'management', full_name = 'Mina Manager' where email = 'mgr-sr@example.com';
update public.profiles set role = 'supervisor', full_name = 'Sam One' where email = 'sup1-sr@example.com';
update public.profiles set role = 'supervisor', full_name = 'Sue Two' where email = 'sup2-sr@example.com';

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

insert into public.bookings (reference, package_code, package_name, price_per_passenger, num_passengers, original_total, total_value, discount_amount,
  amount_collected, outstanding_balance, payment_status, payment_method, flight_type, booking_channel, flight_date, status, passengers, contact,
  created_by_id, assigned_supervisor_id, assigned_supervisor_name, is_quick_sale, created_date) values
 ('S-1', 'full_arrival', 'Full Arrival Assist', 700, 2, 1400, 1400, 0, 1400, 0, 'paid', 'cash', 'arrival', 'walk_in', '2026-12-29', 'completed', '[{"name":"Kofi Mensah"}]', '0241111111',
  '00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e3', 'Sam One', true, '2026-12-29 10:00+00'),
 ('S-2', 'porter_only', 'Porter Service Only', 100, 1, 100, 100, 0, 100, 0, 'paid', 'mobile_money', 'arrival', 'walk_in', '2026-12-29', 'completed', '[{"name":"Ama Owusu"}]', '0242222222',
  '00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000e4', 'Sue Two', true, '2026-12-29 11:00+00'),
 ('S-3', 'full_arrival', 'Full Arrival Assist', 700, 1, 700, 700, 0, 200, 500, 'partially_paid', 'cash', 'arrival', 'online', '2026-12-30', 'confirmed', '[{"name":"Yaw Boateng"}]', '0243333333',
  null, null, null, false, '2026-12-30 09:00+00'),
 ('S-4', 'porter_only', 'Porter Service Only', 100, 1, 100, 100, 0, 0, 0, 'unpaid', null, 'arrival', 'walk_in', '2026-12-30', 'cancelled', '[{"name":"Cancelled Person"}]', '0244444444',
  '00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e3', 'Sam One', true, '2026-12-30 10:00+00');
insert into public.payments (booking_id, booking_reference, amount, method, balance_after, entry_type, recorded_by_name, recorded_by_id)
  select id::text, reference, amount_collected, payment_method, outstanding_balance, 'payment', 'T', 'u1' from public.bookings where amount_collected > 0;

-- ---- who may use it ------------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e3');
select pg_temp.raises('a supervisor cannot use the sales report', $q$select public.sales_report()$q$, '42501');
reset role;
set local role anon;
select pg_temp.raises('a visitor cannot use the sales report', $q$select public.sales_report()$q$, '42501');
reset role;

-- ---- what an admin sees --------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
create temp table r_all as select public.sales_report() as r;
grant all on r_all to public;
select pg_temp.check_that('admin sees every live sale (cancelled hidden by default)', (select (r ->> 'total_count')::int = 3 from r_all));
select pg_temp.check_that('totals: sales 2200, collected 1700, outstanding 500, 4 passengers',
  (select (r #>> '{totals,sales}')::numeric = 2200 and (r #>> '{totals,collected}')::numeric = 1700
          and (r #>> '{totals,outstanding}')::numeric = 500 and (r #>> '{totals,passengers}')::int = 4 from r_all));
select pg_temp.check_that('seller names come with the sale',
  (select bool_and((e ->> 'seller') in ('Sam One', 'Sue Two', 'Online')) from r_all, jsonb_array_elements(r -> 'rows') e));
select pg_temp.check_that('breakdown by seller lists Sam One, Sue Two and Online',
  (select jsonb_array_length(r -> 'by_seller') = 3 from r_all) and (select (r -> 'by_seller' -> 0 ->> 'seller') = 'Sam One' from r_all));
select pg_temp.check_that('breakdown by payment method counts money taken',
  (select coalesce(sum((e ->> 'amount')::numeric), 0) = 1700 from r_all, jsonb_array_elements(r -> 'by_method') e));

select pg_temp.check_that('can include cancelled and still not count them in the money',
  (select (public.sales_report(p_include_cancelled => true) ->> 'total_count')::int = 4
      and (public.sales_report(p_include_cancelled => true) #>> '{totals,sales}')::numeric = 2200));
select pg_temp.check_that('filter by one seller', (select (public.sales_report(p_seller => '00000000-0000-0000-0000-0000000000e4') ->> 'total_count')::int = 1));
select pg_temp.check_that('filter by online', (select (public.sales_report(p_seller => 'online') ->> 'total_count')::int = 1));
select pg_temp.check_that('filter by service', (select (public.sales_report(p_package => 'porter_only') #>> '{totals,sales}')::numeric = 100));
select pg_temp.check_that('filter by channel', (select (public.sales_report(p_channel => 'walk_in') ->> 'total_count')::int = 2));
select pg_temp.check_that('filter by payment status', (select (public.sales_report(p_payment => 'partially_paid') ->> 'total_count')::int = 1));
select pg_temp.check_that('filter by day: 29 Dec only', (select (public.sales_report(p_from => '2026-12-29 00:00+00', p_to => '2026-12-29 23:59:59+00') ->> 'total_count')::int = 2));
select pg_temp.check_that('filter by day: 30 Dec only', (select (public.sales_report(p_from => '2026-12-30 00:00+00', p_to => '2026-12-30 23:59:59+00') ->> 'total_count')::int = 1));
select pg_temp.check_that('search by passenger name', (select (public.sales_report(p_search => 'mensah') ->> 'total_count')::int = 1));
select pg_temp.check_that('search by reference', (select (public.sales_report(p_search => 'S-2') ->> 'total_count')::int = 1));
select pg_temp.check_that('search by phone', (select (public.sales_report(p_search => '0243333') ->> 'total_count')::int = 1));
select pg_temp.check_that('paging: the page is smaller but the totals cover everything',
  (select jsonb_array_length(public.sales_report(p_limit => 1) -> 'rows') = 1 and (public.sales_report(p_limit => 1) ->> 'total_count')::int = 3
      and (public.sales_report(p_limit => 1) #>> '{totals,sales}')::numeric = 2200));
select pg_temp.check_that('newest first', (select (r -> 'rows' -> 0 ->> 'reference') = 'S-3' from r_all));
reset role;

select pg_temp.check_that('filter by time of day: 10:30 to 11:30 on 29 Dec finds only the 11:00 sale',
  (select (public.sales_report(p_from => '2026-12-29 10:30+00', p_to => '2026-12-29 11:30+00') ->> 'total_count')::int = 1
      and (public.sales_report(p_from => '2026-12-29 10:30+00', p_to => '2026-12-29 11:30+00') -> 'rows' -> 0 ->> 'reference') = 'S-2'));
select pg_temp.check_that('a window that starts after the last sale is empty', (select (public.sales_report(p_from => '2026-12-31 00:00+00') ->> 'total_count')::int = 0));
select pg_temp.check_that('the exact moment of the sale is returned', (select (r -> 'rows' -> 2 ->> 'created_date')::timestamptz = '2026-12-29 10:00+00' from r_all));

-- management may look too
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select pg_temp.check_that('management can use the sales report', (select (public.sales_report() ->> 'total_count')::int = 3));
reset role;

-- ---- sales per supervisor per day, week and month ------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
create temp table r_day as select public.sales_by_period('2026-12-29 00:00+00', '2026-12-31 23:59:59+00', 'day') as r;
create temp table r_week as select public.sales_by_period(null, null, 'week') as r;
create temp table r_month as select public.sales_by_period(null, null, 'month') as r;
grant all on r_day, r_week, r_month to public;
select pg_temp.check_that('by day: one line per supervisor per day, cancelled sale left out',
  (select jsonb_array_length(r -> 'cells') = 3
      and r -> 'cells' @> '[{"period":"2026-12-29","seller":"Sam One","sales":1400,"bookings":1}]'
      and r -> 'cells' @> '[{"period":"2026-12-29","seller":"Sue Two","sales":100}]'
      and r -> 'cells' @> '[{"period":"2026-12-30","seller":"Online","sales":700}]' from r_day));
select pg_temp.check_that('by day: totals and the list of supervisors, biggest first',
  (select (r #>> '{totals,sales}')::numeric = 2200 and (r #>> '{totals,collected}')::numeric = 1700 and (r #>> '{totals,bookings}')::int = 3
      and (r -> 'sellers' -> 0 ->> 'seller') = 'Sam One' and jsonb_array_length(r -> 'sellers') = 3 from r_day));
select pg_temp.check_that('by week: both days fall in the week that starts Monday 28 Dec',
  (select jsonb_array_length(r -> 'cells') = 3 and (select bool_and(e ->> 'period' = '2026-12-28') from jsonb_array_elements(r -> 'cells') e) from r_week));
select pg_temp.check_that('by month: named by the first day of the month, a supervisor''s days added together',
  (select (select bool_and(e ->> 'period' = '2026-12-01') from jsonb_array_elements(r -> 'cells') e) and (r #>> '{totals,sales}')::numeric = 2200 from r_month));
select pg_temp.check_that('by day: narrowing to one supervisor',
  (select jsonb_array_length(public.sales_by_period(null, null, 'day', '00000000-0000-0000-0000-0000000000e4') -> 'cells') = 1));
select pg_temp.check_that('by day: a time window narrows it to the minute',
  (select (public.sales_by_period('2026-12-29 10:30+00', '2026-12-29 11:30+00', 'day') #>> '{totals,sales}')::numeric = 100));
select pg_temp.raises('an unknown grouping is refused', $q$select public.sales_by_period(null, null, 'year')$q$, 'invalid_group');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select pg_temp.check_that('management can see it too', (select (public.sales_by_period(null, null, 'day') #>> '{totals,sales}')::numeric = 2200));
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e3');
select pg_temp.raises('a supervisor cannot', $q$select public.sales_by_period()$q$, '42501');
reset role;

-- ---- customers by date and time -------------------------------------------------------------------------
insert into public.customers (id, full_name, phone) values
  ('00000000-0000-0000-0000-00000000c001', 'Early Buyer', '0245000001'),
  ('00000000-0000-0000-0000-00000000c002', 'Late Buyer', '0245000002'),
  ('00000000-0000-0000-0000-00000000c003', 'Never Booked', '0245000003');
update public.bookings set customer_id = '00000000-0000-0000-0000-00000000c001' where reference = 'S-1';
update public.bookings set customer_id = '00000000-0000-0000-0000-00000000c002' where reference = 'S-3';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check_that('customers: no window lists everyone', (select count(*) >= 3 from public.crm_customers()));
-- (a booking links its customer automatically, so Ama Owusu exists from sale S-2 as well)
select pg_temp.check_that('customers: window on 29 Dec finds who bought then, not who bought on 30 Dec',
  (select bool_or(full_name = 'Early Buyer') and not bool_or(full_name = 'Late Buyer') from public.crm_customers('', 'all', 'recent', 50, 0, '2026-12-29 00:00+00', '2026-12-29 23:59:59+00')));
select pg_temp.check_that('customers: a time-of-day window excludes a sale outside it',
  (select bool_or(full_name = 'Ama Owusu') and not bool_or(full_name = 'Early Buyer') from public.crm_customers('', 'all', 'recent', 50, 0, '2026-12-29 10:30+00', '2026-12-29 12:00+00')));
select pg_temp.check_that('customers: the time of their last purchase is returned',
  (select last_booked_at = '2026-12-30 09:00+00' from public.crm_customers('Late')));
select pg_temp.check_that('customers: someone who never booked is left out of a window',
  (select count(*) = 0 from public.crm_customers('Never', 'all', 'recent', 50, 0, '2026-12-01 00:00+00', '2026-12-31 23:59:59+00')));
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e3');
select pg_temp.raises('a supervisor still cannot list customers', $q$select * from public.crm_customers()$q$, '42501');
reset role;

-- ---- every sale gets a customer, and the sale and customer are written to the audit log ------------------
insert into public.bookings (reference, package_code, package_name, price_per_passenger, num_passengers, original_total, total_value, flight_type,
  booking_channel, flight_date, status, passengers, contact, created_by_id, assigned_supervisor_id, assigned_supervisor_name, is_quick_sale) values
 ('S-5', 'porter_only', 'Porter Service Only', 100, 1, 100, 100, 'arrival', 'walk_in', '2026-12-31', 'confirmed', '[{"name":"No Phone Person"}]', '',
  '00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e3', 'Sam One', true),
 ('S-6', 'porter_only', 'Porter Service Only', 100, 1, 100, 100, 'arrival', 'walk_in', '2026-12-31', 'confirmed', '[{"name":""}]', '',
  '00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e3', 'Sam One', true);
select pg_temp.check_that('a sale with no phone still gets a customer record',
  (select b.customer_id is not null and c.full_name = 'No Phone Person' from public.bookings b join public.customers c on c.id = b.customer_id where b.reference = 'S-5'));
select pg_temp.check_that('a sale with no name or phone gets a walk-in customer record',
  (select c.full_name = 'Walk-in customer' from public.bookings b join public.customers c on c.id = b.customer_id where b.reference = 'S-6'));
select pg_temp.check_that('each sale is written to the audit log with the time',
  (select count(*) = 2 from public.audit_log a join public.bookings b on b.id::text = a.record_id where a.table_name = 'bookings' and a.action = 'INSERT' and b.reference in ('S-5', 'S-6')));
select pg_temp.check_that('each new customer is written to the audit log',
  (select count(*) >= 2 from public.audit_log where table_name = 'customers' and action = 'INSERT' and after ->> 'full_name' in ('No Phone Person', 'Walk-in customer')));
select pg_temp.raises('the audit log cannot be edited', $q$update public.audit_log set action = 'X'$q$, 'audit_log is append-only');

rollback;
