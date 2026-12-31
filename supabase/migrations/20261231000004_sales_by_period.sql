-- Sales per supervisor per day, week or month (admin and management).
-- Every sale is counted on the day it was recorded (Ghana time = UTC) under the supervisor who made it ("Online" for website bookings),
-- the same way the Sales list does. Cancelled and no-show bookings are left out. A week runs Monday to Sunday and is named by its Monday;
-- a month by its first day. Read-only; runs with the caller's own rights. Safe to run more than once.

create or replace function public.sales_by_period(
  p_from timestamptz default null, p_to timestamptz default null, p_group text default 'day', p_seller text default null,
  p_package text default null, p_channel text default null, p_payment text default null
) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare result jsonb;
begin
  if public.app_role() not in ('admin', 'management') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_group not in ('day', 'week', 'month') then
    raise exception 'invalid_group' using errcode = 'P0001';
  end if;

  with f as (
    select date_trunc(p_group, b.created_date at time zone 'utc')::date as period,
           case when b.booking_channel = 'walk_in' then coalesce(nullif(b.assigned_supervisor_id, ''), nullif(b.created_by_id, ''), 'unknown') else 'online' end as seller_id,
           case when b.booking_channel = 'walk_in' then coalesce(nullif(b.assigned_supervisor_name, ''), nullif(pr.full_name, ''), 'Unknown') else 'Online' end as seller_name,
           b.total_value, b.amount_collected, b.outstanding_balance, b.num_passengers
    from public.bookings b
    left join public.profiles pr on pr.id::text = b.created_by_id
    where b.status not in ('cancelled', 'no_show')
      and (p_from is null or b.created_date >= p_from)
      and (p_to is null or b.created_date <= p_to)
      and (nullif(p_package, '') is null or b.package_code = p_package)
      and (nullif(p_channel, '') is null or b.booking_channel = p_channel)
      and (nullif(p_payment, '') is null or b.payment_status = p_payment)
  ), g as (
    select * from f where nullif(p_seller, '') is null or seller_id = p_seller
  ), cells as (
    select period, seller_id, min(seller_name) as seller_name, count(*) as bookings, coalesce(sum(num_passengers), 0) as passengers,
           coalesce(sum(total_value), 0) as sales, coalesce(sum(amount_collected), 0) as collected, coalesce(sum(outstanding_balance), 0) as outstanding
    from g group by period, seller_id
  )
  select jsonb_build_object(
    'group', p_group,
    'cells', coalesce((select jsonb_agg(jsonb_build_object('period', period, 'seller_id', seller_id, 'seller', seller_name, 'bookings', bookings,
                'passengers', passengers, 'sales', sales, 'collected', collected, 'outstanding', outstanding) order by period desc, sales desc)
              from (select * from cells order by period desc limit 5000) c), '[]'::jsonb),
    'sellers', coalesce((select jsonb_agg(jsonb_build_object('seller_id', seller_id, 'seller', seller_name, 'bookings', bookings, 'sales', sales, 'collected', collected) order by sales desc)
              from (select seller_id, min(seller_name) as seller_name, sum(bookings) as bookings, sum(sales) as sales, sum(collected) as collected from cells group by seller_id) s), '[]'::jsonb),
    'totals', (select jsonb_build_object('bookings', coalesce(sum(bookings), 0), 'passengers', coalesce(sum(passengers), 0), 'sales', coalesce(sum(sales), 0),
                'collected', coalesce(sum(collected), 0), 'outstanding', coalesce(sum(outstanding), 0)) from cells)
  ) into result;
  return result;
end $$;

revoke execute on function public.sales_by_period(timestamptz, timestamptz, text, text, text, text, text) from public, anon;
grant execute on function public.sales_by_period(timestamptz, timestamptz, text, text, text, text, text) to authenticated, service_role;
