-- Porters are paid per shift: each shift's commissions are added up and paid together after the shift.
-- Safe to run more than once.
--
-- Which shift a job belongs to is when the porter worked it, with the shift times from Settings (morning and night start):
--   * a desk sale (quick sale): the moment it was sold;
--   * a booking from the website: its flight date and time (12:00 when no time was given).
-- A night shift that runs past midnight belongs to the day it started on. The commission is the amount stored on the booking.

alter table public.porter_payouts add column if not exists shift text check (shift in ('morning', 'night'));

create or replace function public.booking_work_time(b public.bookings) returns timestamptz
language sql stable set search_path = public as $$
  select case
    when coalesce(b.is_quick_sale, false) then b.created_date
    when b.flight_date ~ '^\d{4}-\d{2}-\d{2}$' then
      (b.flight_date || ' ' || case when b.scheduled_flight_time ~ '^([01]?\d|2[0-3]):[0-5]\d$' then b.scheduled_flight_time else '12:00' end)::timestamp at time zone 'UTC'
    else b.created_date
  end
$$;

-- The shift a moment falls in: its date (a night shift after midnight belongs to the day before) and 'morning' or 'night'.
create or replace function public.shift_period(p_ts timestamptz) returns date
language sql stable security definer set search_path = public as $$
  select case when (p_ts at time zone 'UTC')::time < (select value from public.app_settings where key = 'shift_morning_start')::time
              then (p_ts at time zone 'UTC')::date - 1 else (p_ts at time zone 'UTC')::date end
$$;
create or replace function public.shift_kind(p_ts timestamptz) returns text
language sql stable security definer set search_path = public as $$
  select case when (p_ts at time zone 'UTC')::time >= (select value from public.app_settings where key = 'shift_morning_start')::time
               and (p_ts at time zone 'UTC')::time < (select value from public.app_settings where key = 'shift_night_start')::time
              then 'morning' else 'night' end
$$;
grant execute on function public.booking_work_time(public.bookings) to authenticated, service_role;
grant execute on function public.shift_period(timestamptz) to authenticated, service_role;
grant execute on function public.shift_kind(timestamptz) to authenticated, service_role;

-- Payouts made before this change belonged to a whole day. File each under the shift the porter worked
-- (morning if they worked it, otherwise night). A payout in a month the accountant has closed is left as it is.
do $$
declare r record; s text;
begin
  for r in select id, porter_key, pay_date from public.porter_payouts where shift is null loop
    select case when exists (
      select 1 from public.bookings b cross join lateral jsonb_array_elements(coalesce(b.porters, '[]'::jsonb)) e
      where b.status = 'completed'
        and coalesce(nullif(e ->> 'porter_id', ''), lower(btrim(e ->> 'porter_name'))) = r.porter_key
        and public.shift_period(public.booking_work_time(b)) = r.pay_date and public.shift_kind(public.booking_work_time(b)) = 'morning'
    ) then 'morning' else 'night' end into s;
    begin
      update public.porter_payouts set shift = s where id = r.id;
    exception when others then null;
    end;
  end loop;
end $$;

drop function if exists public.porter_earnings(date);
drop function if exists public.pay_porter(text, date);

-- What each porter earned in a shift (or, with no shift given, in the whole day), and what has been paid for it.
-- A job counts once its booking is completed; cancelled and no-show bookings earn nothing.
create or replace function public.porter_earnings(p_date date, p_shift text default null) returns table (
  porter_key text, porter_name text, jobs integer, passengers integer, earned numeric, paid numeric, balance numeric,
  last_paid_at timestamptz, bookings jsonb
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_permission('porter_pay.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_shift is not null and p_shift not in ('morning', 'night') then raise exception 'invalid_shift' using errcode = 'P0001'; end if;
  return query
  with work as (
    select coalesce(nullif(e ->> 'porter_id', ''), lower(btrim(e ->> 'porter_name'))) as k,
           btrim(e ->> 'porter_name') as nm,
           b.reference as ref,
           coalesce((e ->> 'passengers_handled')::integer, 0) as pax,
           coalesce((e ->> 'commission')::numeric, 0) as pay
    from public.bookings b, jsonb_array_elements(coalesce(b.porters, '[]'::jsonb)) e
    where b.status = 'completed'
      and coalesce(btrim(e ->> 'porter_name'), '') <> ''
      and (b.flight_date between to_char(p_date - 1, 'YYYY-MM-DD') and to_char(p_date + 1, 'YYYY-MM-DD')
           or (b.created_date >= ((p_date - 1)::timestamp at time zone 'UTC') and b.created_date < ((p_date + 3)::timestamp at time zone 'UTC')))
      and public.shift_period(public.booking_work_time(b)) = p_date
      and (p_shift is null or public.shift_kind(public.booking_work_time(b)) = p_shift)
  ), earned as (
    select w.k, max(w.nm) as nm, count(*)::integer as jobs, sum(w.pax)::integer as pax, sum(w.pay) as pay,
           jsonb_agg(jsonb_build_object('reference', w.ref, 'passengers', w.pax, 'amount', w.pay) order by w.ref) as refs
    from work w group by w.k
  ), given as (
    select p.porter_key as k, sum(p.amount) as paid, max(p.created_date) as last_at
    from public.porter_payouts p where p.pay_date = p_date and (p_shift is null or p.shift = p_shift) group by p.porter_key
  )
  select e.k, e.nm, e.jobs, e.pax, round(e.pay, 2), round(coalesce(g.paid, 0), 2), round(e.pay - coalesce(g.paid, 0), 2), g.last_at, e.refs
  from earned e left join given g on g.k = e.k
  order by e.nm;
end $$;

-- Pays what is still owed to one porter for one shift.
create or replace function public.pay_porter(p_porter_key text, p_date date, p_shift text) returns public.porter_payouts
language plpgsql security definer set search_path = public as $$
declare r record; row public.porter_payouts; payer text;
begin
  if not public.has_permission('porter_pay.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_shift is null or p_shift not in ('morning', 'night') then raise exception 'invalid_shift' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('porter_pay:' || p_porter_key || ':' || p_date::text || ':' || p_shift));
  select * into r from public.porter_earnings(p_date, p_shift) e where e.porter_key = p_porter_key;
  if not found or r.balance <= 0 then raise exception 'nothing_due' using errcode = 'P0001'; end if;
  select coalesce(nullif(full_name, ''), email) into payer from public.profiles where id = auth.uid();
  insert into public.porter_payouts (porter_key, porter_name, pay_date, shift, passengers, amount, paid_by_id, paid_by_name)
  values (r.porter_key, r.porter_name, p_date, p_shift, r.passengers, r.balance, auth.uid()::text, payer)
  returning * into row;
  return row;
end $$;

revoke all on function public.porter_earnings(date, text) from public, anon;
revoke all on function public.pay_porter(text, date, text) from public, anon;
grant execute on function public.porter_earnings(date, text) to authenticated;
grant execute on function public.pay_porter(text, date, text) to authenticated;

-- The porter's own dashboard: the earnings by day follow the same shifts.
create or replace function public.porter_dashboard(p_porter uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me record;
  today date := (now() at time zone 'Africa/Accra')::date;
  key_name text;
  result jsonb;
begin
  select id, btrim(full_name) as full_name, phone_number, active into me from public.porters where id = p_porter;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  key_name := lower(me.full_name);

  select jsonb_build_object(
    'porter', jsonb_build_object('id', me.id, 'name', me.full_name, 'phone', me.phone_number, 'active', me.active),
    'today', today,

    -- the porter rosters this month and next that this porter is on (the website works out each day from the pattern)
    'rosters', coalesce((
      select jsonb_agg(jsonb_build_object('month', r.month, 'anchor_date', r.anchor_date, 'phases', r.phases, 'group_no', m.group_no) order by r.month)
      from public.shift_rosters r
      join public.shift_roster_members m on m.roster_id = r.id
      where r.kind = 'porter'
        and r.month between date_trunc('month', today)::date and (date_trunc('month', today) + interval '1 month')::date
        and (m.person_id = me.id::text or (m.person_id like 'name:%' and lower(btrim(m.person_name)) = key_name))
    ), '[]'::jsonb),

    -- jobs from 3 days ago to 30 days ahead, only the porter's own entry on each booking, and no passenger contact details
    'jobs', coalesce((
      select jsonb_agg(j order by j ->> 'flight_date', j ->> 'scheduled_flight_time', j ->> 'reference')
      from (
        select jsonb_build_object(
          'reference', b.reference, 'flight_type', b.flight_type, 'airline', b.airline, 'flight_number', b.flight_number,
          'flight_date', b.flight_date, 'scheduled_flight_time', b.scheduled_flight_time, 'package_name', b.package_name,
          'status', b.status, 'lounge_used', b.lounge_used,
          'lead_passenger', nullif(btrim(b.passengers -> 0 ->> 'name'), ''), 'num_passengers', b.num_passengers,
          'total_bags', b.total_bags, 'special_requests', nullif(btrim(b.special_requests), ''),
          'supervisor_name', b.assigned_supervisor_name,
          'supervisor_phone', (select d.phone from public.supervisor_directory d where d.user_id = b.assigned_supervisor_id and d.active limit 1),
          'passengers_handled', coalesce((e ->> 'passengers_handled')::integer, 0),
          'commission', coalesce((e ->> 'commission')::numeric, 0),
          'done_at', nullif(e ->> 'done_at', '')
        ) as j
        from public.bookings b
        cross join lateral jsonb_array_elements(b.porters) e
        where b.status in ('confirmed', 'assigned', 'in_progress', 'completed')
          and b.flight_date between to_char(today - 3, 'YYYY-MM-DD') and to_char(today + 30, 'YYYY-MM-DD')
          and (e ->> 'porter_id' = me.id::text or (coalesce(e ->> 'porter_id', '') = '' and lower(btrim(e ->> 'porter_name')) = key_name))
      ) q
    ), '[]'::jsonb),

    -- what was earned (completed jobs only, the same rule the office uses) and what has been paid, shift-day by shift-day for 90 days (a job belongs to the shift it was worked in)
    'earnings', coalesce((
      select jsonb_agg(jsonb_build_object('date', d.day, 'jobs', d.jobs, 'passengers', d.pax, 'earned', d.earned, 'paid', d.paid) order by d.day desc)
      from (
        select coalesce(w.day, g.day) as day, coalesce(w.jobs, 0) as jobs, coalesce(w.pax, 0) as pax,
               round(coalesce(w.earned, 0), 2) as earned, round(coalesce(g.paid, 0), 2) as paid
        from (
          select public.shift_period(public.booking_work_time(b)) as day, count(*)::integer as jobs, sum(coalesce((e ->> 'passengers_handled')::integer, 0))::integer as pax,
                 sum(coalesce((e ->> 'commission')::numeric, 0)) as earned
          from public.bookings b cross join lateral jsonb_array_elements(b.porters) e
          where b.status = 'completed' and public.booking_work_time(b) >= ((today - 91)::timestamp at time zone 'UTC')
            and (e ->> 'porter_id' = me.id::text or (coalesce(e ->> 'porter_id', '') = '' and lower(btrim(e ->> 'porter_name')) = key_name))
          group by 1
        ) w
        full join (
          select p.pay_date as day, sum(p.amount) as paid from public.porter_payouts p
          where p.pay_date >= today - 90 and p.porter_key in (me.id::text, key_name) group by 1
        ) g on g.day = w.day
      ) d
    ), '[]'::jsonb)
  ) into result;
  return result;
end $$;
