-- Porter pay shows each porter's phone number. It is read from the porters register inside the function, so everyone allowed to use
-- Porter pay sees it (managers cannot read the register itself). A job entered by name only is matched to the register by name.
-- Safe to run more than once.

drop function if exists public.porter_earnings(date, text);

-- What each porter earned in a shift (or, with no shift given, in the whole day), and what has been paid for it.
-- A job counts once its booking is completed; cancelled and no-show bookings earn nothing.
create or replace function public.porter_earnings(p_date date, p_shift text default null) returns table (
  porter_key text, porter_name text, jobs integer, passengers integer, earned numeric, paid numeric, balance numeric,
  last_paid_at timestamptz, bookings jsonb, porter_phone text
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
  select e.k, e.nm, e.jobs, e.pax, round(e.pay, 2), round(coalesce(g.paid, 0), 2), round(e.pay - coalesce(g.paid, 0), 2), g.last_at, e.refs,
         (select nullif(btrim(pr.phone_number), '') from public.porters pr where pr.id::text = e.k or lower(btrim(pr.full_name)) = e.k order by (pr.id::text = e.k) desc limit 1)
  from earned e left join given g on g.k = e.k
  order by e.nm;
end $$;

revoke all on function public.porter_earnings(date, text) from public, anon;
grant execute on function public.porter_earnings(date, text) to authenticated;
