-- Shift report that lists EVERY sale and the other things a manager needs to check a shift.
-- Until now the report held only payment lines (service, amount, method). It now also carries, for each sale made in the shift: time of
-- sale, reference, passenger and phone, service, passengers, total, discount, paid in the shift, paid to date, balance still owed, method,
-- status, flight, porters and lounge; plus the number and value of sales, discounts given, what is still owed on the shift's sales,
-- refunds paid back in the shift (taken off the expected cash when paid in cash), cancelled or no-show sales, and lounge passengers.
-- Filed reports keep all of this. Reports already filed are unchanged (their sales list is empty). Safe to run more than once.

alter table public.shift_reports
  add column if not exists sales_entries jsonb not null default '[]'::jsonb,
  add column if not exists sales_count integer,
  add column if not exists sales_total numeric(12,2),
  add column if not exists discounts_total numeric(12,2),
  add column if not exists refunds_total numeric(12,2),
  add column if not exists refund_entries jsonb not null default '[]'::jsonb,
  add column if not exists cancelled_sales integer,
  add column if not exists lounge_passengers integer;

create or replace function public.build_shift_report(p_supervisor_id text, p_period date, p_shift text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare w_start timestamptz; w_end timestamptz; result jsonb;
begin
  if p_shift not in ('morning', 'night') then raise exception 'invalid_shift' using errcode = 'P0001'; end if;
  select start_ts, end_ts into w_start, w_end from public.shift_window(p_period, p_shift);

  with pay as (
    select p.amount, p.method, b.id as booking_id, b.package_code, b.num_passengers
    from public.payments p join public.bookings b on b.id::text = p.booking_id
    where p.recorded_by_id = p_supervisor_id and p.entry_type = 'payment'
      and p.created_date >= w_start and p.created_date < w_end
  ),
  first_pay as (  -- a booking belongs to the shift in which this supervisor took its first payment
    select distinct on (p.booking_id) p.booking_id, p.recorded_by_id, p.created_date
    from public.payments p where p.entry_type = 'payment' order by p.booking_id, p.created_date
  ),
  handled as (
    select b.* from public.bookings b join first_pay f on f.booking_id = b.id::text
    where f.recorded_by_id = p_supervisor_id and f.created_date >= w_start and f.created_date < w_end
  ),
  ma as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'service_type', public.report_service_type(package_code),
             'amount_paid', amount,
             'payment_method', case method when 'mobile_money' then 'momo' when 'card' then 'pos' when 'corporate_account' then 'account' when 'online' then 'online' else 'cash' end)
           order by booking_id), '[]'::jsonb) as entries,
           coalesce(sum(amount), 0) as total
    from pay where not public.is_porter_service(package_code)
  ),
  po as (
    select count(distinct booking_id) as n, coalesce(sum(amount), 0) as amt,
           case mode() within group (order by method) when 'mobile_money' then 'momo' when 'card' then 'pos' when 'corporate_account' then 'account' when 'online' then 'online' when 'cash' then 'cash' end as m
    from pay where public.is_porter_service(package_code)
  ),
  pr as (
    select e ->> 'porter_name' as name, sum((e ->> 'passengers_handled')::int) as pax, sum((e ->> 'commission')::numeric) as comm
    from handled h, jsonb_array_elements(h.porters) e group by 1
  ),
  prj as (
    select coalesce(jsonb_agg(jsonb_build_object('porter_id', '', 'porter_name', name, 'porter_phone', '', 'passengers_handled', pax, 'commission', comm) order by name), '[]'::jsonb) as entries,
           coalesce(sum(pax), 0) as pax, coalesce(sum(comm), 0) as comm
    from pr
  ),
  porter_gaps as (  -- services in this shift without a porter for every passenger (one porter handles one passenger; a meet and assist may need none)
    select count(*) filter (where booking_channel = 'walk_in') as desk, count(*) filter (where booking_channel is distinct from 'walk_in') as website
    from handled where coalesce((select sum(coalesce((e ->> 'passengers_handled')::int, 0)) from jsonb_array_elements(coalesce(porters, '[]'::jsonb)) e), 0) < num_passengers - coalesce(porters_waived, 0)
  ),
  sc as (  -- commission this supervisor marked during the shift: taken off the day's takings like the porters' commission
    select coalesce(sum(b.supervisor_commission), 0) as amt, count(*) as n
    from public.bookings b
    where b.supervisor_commission_by = p_supervisor_id and b.supervisor_commission > 0
      and b.supervisor_commission_at >= w_start and b.supervisor_commission_at < w_end
  ),
  moves as (  -- status changes this supervisor made in the window
    select after ->> 'status' as status from public.audit_log
    where table_name = 'bookings' and actor_id = p_supervisor_id and at >= w_start and at < w_end
      and ((action = 'UPDATE' and before ->> 'status' is distinct from after ->> 'status') or action = 'INSERT')
  ),
  sold as (  -- every sale this supervisor made in the window: desk sales assigned to them, or anything they created themselves
    select b.* from public.bookings b
    where b.created_date >= w_start and b.created_date < w_end
      and (b.created_by_id = p_supervisor_id or (b.booking_channel = 'walk_in' and b.assigned_supervisor_id = p_supervisor_id))
  ),
  refunds as (  -- money this supervisor paid back in the window
    select p.booking_reference as reference, p.amount, p.method, p.created_date
    from public.payments p
    where p.recorded_by_id = p_supervisor_id and p.entry_type = 'refund' and p.created_date >= w_start and p.created_date < w_end
  ),
  sales as (  -- the sales made in the shift, plus earlier sales this supervisor took a payment on in the shift
    select b.*, (b.id in (select id from sold)) as sold_here,
           coalesce((select sum(amount) from pay where pay.booking_id = b.id), 0) as taken_here,
           (select string_agg(distinct method, ', ') from pay where pay.booking_id = b.id) as methods_here
    from public.bookings b where b.id in (select id from sold union select booking_id from pay)
  ),
  live_sales as (select * from sales where sold_here and status not in ('cancelled', 'no_show'))
  select jsonb_build_object(
    'supervisor_id', p_supervisor_id,
    'shift_type', p_shift,
    'shift_date', p_period::text,
    'reporting_period_start', p_period::text,
    'reporting_period_end', (w_end at time zone 'UTC')::date::text,
    'shift_start', to_char(w_start at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI'),
    'shift_end', to_char(w_end at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI'),
    'meet_assist_entries', ma.entries,
    'meet_assist_total_paid', ma.total,
    'porter_total_bookings', po.n,
    'porter_amount_paid', po.amt,
    'porter_payment_method', po.m,
    'porter_entries', prj.entries,
    'porter_total_passengers', prj.pax,
    'porter_total_commission', prj.comm,
    'porter_count', (select count(*) from pr),
    'total_commission', prj.comm,
    'grand_total_paid', ma.total + po.amt,
    'total_collected', ma.total + po.amt,
    'total_revenue', ma.total + po.amt,
    'supervisor_commission', sc.amt,
    'supervisor_commission_count', sc.n,
    'net_after_commission', round(ma.total + po.amt - prj.comm - sc.amt, 2),
    'porters_missing', pg.desk,
    'porters_missing_refs', coalesce((select jsonb_agg(reference order by reference) from handled
      where booking_channel = 'walk_in' and coalesce((select sum(coalesce((e ->> 'passengers_handled')::int, 0)) from jsonb_array_elements(coalesce(porters, '[]'::jsonb)) e), 0) < num_passengers - coalesce(porters_waived, 0)), '[]'::jsonb),
    'porters_awaiting_management', pg.website,
    'total_outstanding', (select coalesce(sum(outstanding_balance), 0) from live_sales),
    'sales_count', (select count(*) from live_sales),
    'sales_total', (select coalesce(sum(total_value), 0) from live_sales),
    'discounts_total', (select coalesce(sum(discount_amount), 0) from live_sales),
    'cancelled_sales', (select count(*) from sales where sold_here and status in ('cancelled', 'no_show')),
    'lounge_passengers', (select coalesce(sum(num_passengers), 0) from live_sales where coalesce(lounge_used, '') <> ''),
    'refunds_total', coalesce((select sum(amount) from refunds), 0),
    'refund_entries', coalesce((select jsonb_agg(jsonb_build_object('reference', reference, 'amount', amount, 'method', method, 'at', created_date) order by created_date) from refunds), '[]'::jsonb),
    'sales_entries', coalesce((select jsonb_agg(jsonb_build_object(
        'booking_id', id, 'reference', reference, 'sold_at', created_date, 'sold_in_shift', sold_here,
        'passenger_name', coalesce(passengers -> 0 ->> 'name', ''), 'phone', coalesce(contact, ''),
        'service', package_name, 'passengers', num_passengers, 'total', total_value, 'discount', coalesce(discount_amount, 0),
        'discount_code', coalesce(discount_code, ''), 'paid_this_shift', taken_here, 'paid_to_date', amount_collected,
        'balance', outstanding_balance, 'payment_method', coalesce(methods_here, ''), 'payment_status', payment_status, 'status', status,
        'channel', booking_channel, 'flight_type', flight_type, 'flight', btrim(concat_ws(' ', airline, flight_number, flight_date)),
        'porters', coalesce((select string_agg(e ->> 'porter_name', ', ') from jsonb_array_elements(coalesce(porters, '[]'::jsonb)) e), ''),
        'lounge', coalesce(lounge_used, '')) order by created_date, reference) from sales), '[]'::jsonb),
    'cash_expected', round(coalesce((select sum(amount) from pay where method = 'cash'), 0) - coalesce((select sum(amount) from refunds where method = 'cash'), 0), 2),
    'booking_count', (select count(*) from handled),
    'total_passengers', coalesce((select sum(num_passengers) from handled), 0),
    'booking_ids', coalesce((select jsonb_agg(id) from handled), '[]'::jsonb),
    'completed', (select count(*) from moves where status = 'completed'),
    'cancellations', (select count(*) from moves where status = 'cancelled'),
    'no_shows', (select count(*) from moves where status = 'no_show')
  ) into result
  from ma, po, prj, porter_gaps pg, sc;
  return result;
end $$;

create or replace function public.create_shift_report(
  p_supervisor_id text, p_supervisor_name text, p_period date, p_shift text, p_cash_counted numeric, p_remarks text
) returns public.shift_reports
language plpgsql security definer set search_path = public as $$
declare built jsonb; r public.shift_reports;
begin
  if p_cash_counted is null or p_cash_counted < 0 then raise exception 'cash_count_required' using errcode = 'P0001'; end if;
  if p_period > current_date then raise exception 'future_period' using errcode = 'P0001'; end if;
  built := public.build_shift_report(p_supervisor_id, p_period, p_shift);
  -- Every service the supervisor sold at the desk needs a porter on it, so the commission can be taken off the sales.
  if (built ->> 'porters_missing')::int > 0 then raise exception 'porter_missing' using errcode = 'P0001'; end if;

  begin
    insert into public.shift_reports (
      supervisor_id, supervisor_name, shift_type, shift_date, shift_start, shift_end, reporting_period_start, reporting_period_end,
      meet_assist_entries, meet_assist_total_paid, porter_total_bookings, porter_amount_paid, porter_payment_method, porter_entries,
      porter_total_passengers, porter_total_commission, porter_count, total_commission, grand_total_paid, total_collected, total_revenue,
      total_outstanding, net_after_commission, supervisor_commission, cash_expected, cash_counted, cash_variance, booking_count, total_passengers, booking_ids,
      completed, cancellations, no_shows, sales_entries, sales_count, sales_total, discounts_total, refunds_total, refund_entries, cancelled_sales, lounge_passengers, remarks, system_generated, created_by_id, updated_by_id)
    values (
      p_supervisor_id, p_supervisor_name, p_shift, built ->> 'shift_date', built ->> 'shift_start', built ->> 'shift_end',
      built ->> 'reporting_period_start', built ->> 'reporting_period_end',
      built -> 'meet_assist_entries', (built ->> 'meet_assist_total_paid')::numeric, (built ->> 'porter_total_bookings')::int,
      (built ->> 'porter_amount_paid')::numeric, built ->> 'porter_payment_method', built -> 'porter_entries',
      (built ->> 'porter_total_passengers')::int, (built ->> 'porter_total_commission')::numeric, (built ->> 'porter_count')::int,
      (built ->> 'total_commission')::numeric, (built ->> 'grand_total_paid')::numeric, (built ->> 'total_collected')::numeric,
      (built ->> 'total_revenue')::numeric, (built ->> 'total_outstanding')::numeric, (built ->> 'net_after_commission')::numeric, (built ->> 'supervisor_commission')::numeric, (built ->> 'cash_expected')::numeric, p_cash_counted,
      round(p_cash_counted - (built ->> 'cash_expected')::numeric, 2), (built ->> 'booking_count')::int,
      (built ->> 'total_passengers')::int, built -> 'booking_ids', (built ->> 'completed')::int, (built ->> 'cancellations')::int,
      (built ->> 'no_shows')::int, built -> 'sales_entries', (built ->> 'sales_count')::int, (built ->> 'sales_total')::numeric, (built ->> 'discounts_total')::numeric, (built ->> 'refunds_total')::numeric, built -> 'refund_entries', (built ->> 'cancelled_sales')::int, (built ->> 'lounge_passengers')::int, left(coalesce(p_remarks, ''), 1000), true, p_supervisor_id, p_supervisor_id)
    returning * into r;
  exception when unique_violation then
    raise exception 'duplicate_report' using errcode = 'P0001';
  end;
  -- The commissions in this report can no longer be changed.
  update public.bookings set supervisor_commission_locked = true
  where supervisor_commission_by = p_supervisor_id and supervisor_commission > 0 and not supervisor_commission_locked
    and supervisor_commission_at >= (select start_ts from public.shift_window(p_period, p_shift))
    and supervisor_commission_at < (select end_ts from public.shift_window(p_period, p_shift));
  return r;
end $$;
