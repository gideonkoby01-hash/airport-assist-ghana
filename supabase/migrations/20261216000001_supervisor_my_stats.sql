-- A supervisor's own numbers, one row per day: passengers they sold to, meet and assist services they served, and the commission
-- they earned. A supervisor sees only their own; an admin who is also on the roster sees theirs. Days are UTC days (Ghana time).
-- Nothing is written. Safe to run more than once.
--   passengers_sold    : passengers on the bookings whose first payment this supervisor recorded (the day of that payment),
--                        not counting cancelled or no-show bookings. sales is the number of those bookings.
--   meet_assist_served : meet and assist bookings (anything except Porter Service Only) assigned to them and in progress or
--                        completed, on the booking's flight date.
--   commission         : the commission marked for them on the day it was marked (commission_count is how many bookings).
create or replace function public.supervisor_my_stats(p_from date, p_to date)
returns table (day date, passengers_sold integer, sales integer, meet_assist_served integer, commission numeric, commission_count integer)
language plpgsql stable security definer set search_path = public as $$
declare me text := auth.uid()::text;
begin
  if me is null or public.app_role() not in ('supervisor', 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'invalid_range' using errcode = 'P0001'; end if;
  if p_to - p_from > 400 then raise exception 'range_too_long' using errcode = 'P0001'; end if;

  return query
  with days as (
    select d::date as d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
  ),
  sold as (  -- a booking is sold by whoever took its first payment
    select (p.created_date at time zone 'UTC')::date as d, b.num_passengers as pax
    from public.payments p
    join public.bookings b on b.id::text = p.booking_id
    where p.recorded_by_id = me and p.entry_type = 'payment'
      and p.created_date >= (p_from::timestamp at time zone 'UTC') and p.created_date < ((p_to + 1)::timestamp at time zone 'UTC')
      and b.status not in ('cancelled', 'no_show')
      and not exists (
        select 1 from public.payments q
        where q.booking_id = p.booking_id and q.entry_type = 'payment' and (q.created_date, q.id) < (p.created_date, p.id)
      )
  ),
  sold_by_day as (select d, sum(pax)::int as pax, count(*)::int as n from sold group by d),
  served as (
    select b.flight_date::date as d, count(*)::int as n
    from public.bookings b
    where b.assigned_supervisor_id = me and b.package_code <> 'porter_only' and b.status in ('in_progress', 'completed')
      and b.flight_date ~ '^\d{4}-\d{2}-\d{2}$'
      and b.flight_date::date between p_from and p_to
    group by 1
  ),
  earned as (
    select (b.supervisor_commission_at at time zone 'UTC')::date as d, sum(b.supervisor_commission) as amt, count(*)::int as n
    from public.bookings b
    where b.supervisor_commission_by = me and b.supervisor_commission > 0
      and b.supervisor_commission_at >= (p_from::timestamp at time zone 'UTC') and b.supervisor_commission_at < ((p_to + 1)::timestamp at time zone 'UTC')
    group by 1
  )
  select days.d, coalesce(sold_by_day.pax, 0), coalesce(sold_by_day.n, 0), coalesce(served.n, 0), coalesce(earned.amt, 0), coalesce(earned.n, 0)
  from days
  left join sold_by_day on sold_by_day.d = days.d
  left join served on served.d = days.d
  left join earned on earned.d = days.d
  order by days.d;
end $$;
revoke all on function public.supervisor_my_stats(date, date) from public, anon;
grant execute on function public.supervisor_my_stats(date, date) to authenticated;
