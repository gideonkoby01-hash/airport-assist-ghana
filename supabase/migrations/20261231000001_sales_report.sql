-- Sales tracking for admin and management: every sale (desk quick sales and online bookings) with who sold it, filtered by date,
-- seller, service, channel and payment, with totals and breakdowns worked out by the database over ALL matching sales (not just the
-- page on screen). Read-only. Runs with the caller's own rights, so row security still decides what they can see.
-- A sale is dated by the exact moment it was recorded (the database stamps this itself; Ghana time = UTC), so the report can be
-- narrowed to a date AND a time of day (for example one shift). "Seller" is the supervisor who made a desk sale, or "Online".
-- Cancelled and no-show bookings are hidden unless asked for and never count towards the money totals.
-- Safe to run more than once.

create or replace function public.sales_report(
  p_from timestamptz default null, p_to timestamptz default null, p_seller text default null, p_package text default null,
  p_channel text default null, p_payment text default null, p_search text default null,
  p_include_cancelled boolean default false, p_limit integer default 50, p_offset integer default 0
) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  term text := nullif(btrim(coalesce(p_search, '')), '');
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 500);
  off integer := greatest(coalesce(p_offset, 0), 0);
  result jsonb;
begin
  if public.app_role() not in ('admin', 'management') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with f as (
    select b.*,
           case when b.booking_channel = 'walk_in' then coalesce(nullif(b.assigned_supervisor_id, ''), nullif(b.created_by_id, ''), 'unknown') else 'online' end as seller_id,
           case when b.booking_channel = 'walk_in' then coalesce(nullif(b.assigned_supervisor_name, ''), nullif(pr.full_name, ''), 'Unknown') else 'Online' end as seller_name
    from public.bookings b
    left join public.profiles pr on pr.id::text = b.created_by_id
    where (p_from is null or b.created_date >= p_from)
      and (p_to is null or b.created_date <= p_to)
      and (nullif(p_package, '') is null or b.package_code = p_package)
      and (nullif(p_channel, '') is null or b.booking_channel = p_channel)
      and (nullif(p_payment, '') is null or b.payment_status = p_payment)
      and (p_include_cancelled or b.status not in ('cancelled', 'no_show'))
      and (term is null
           or b.reference ilike '%' || term || '%'
           or b.passengers::text ilike '%' || term || '%'
           or coalesce(b.contact, '') ilike '%' || term || '%'
           or coalesce(b.contact_email, '') ilike '%' || term || '%'
           or coalesce(b.assigned_supervisor_name, '') ilike '%' || term || '%')
  ), g as (
    select * from f where nullif(p_seller, '') is null or seller_id = p_seller
  ), live as (
    select * from g where status not in ('cancelled', 'no_show')
  )
  select jsonb_build_object(
    'total_count', (select count(*) from g),
    'totals', (select jsonb_build_object(
        'bookings', count(*), 'passengers', coalesce(sum(num_passengers), 0), 'sales', coalesce(sum(total_value), 0),
        'collected', coalesce(sum(amount_collected), 0), 'outstanding', coalesce(sum(outstanding_balance), 0),
        'discounts', coalesce(sum(discount_amount), 0)) from live),
    'by_seller', coalesce((select jsonb_agg(x order by (x ->> 'sales')::numeric desc) from (
        select jsonb_build_object('seller_id', seller_id, 'seller', seller_name, 'bookings', count(*), 'sales', coalesce(sum(total_value), 0),
               'collected', coalesce(sum(amount_collected), 0), 'outstanding', coalesce(sum(outstanding_balance), 0)) as x
        from f where status not in ('cancelled', 'no_show') group by seller_id, seller_name) s), '[]'::jsonb),
    'by_service', coalesce((select jsonb_agg(x order by (x ->> 'sales')::numeric desc) from (
        select jsonb_build_object('package_code', package_code, 'package_name', package_name, 'bookings', count(*), 'passengers', coalesce(sum(num_passengers), 0),
               'sales', coalesce(sum(total_value), 0)) as x
        from live group by package_code, package_name) s), '[]'::jsonb),
    'by_method', coalesce((select jsonb_agg(x order by (x ->> 'amount')::numeric desc) from (
        select jsonb_build_object('method', coalesce(p.method, 'other'),
               'amount', sum(case p.entry_type when 'payment' then p.amount when 'refund' then -p.amount else 0 end)) as x
        from public.payments p where p.booking_id in (select id::text from live) and p.entry_type in ('payment', 'refund') group by p.method) s), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(r order by (r ->> 'created_date') desc) from (
        select jsonb_build_object(
          'id', id, 'created_date', created_date, 'reference', reference, 'package_name', package_name,
          'passenger_name', coalesce(passengers -> 0 ->> 'name', ''), 'num_passengers', num_passengers, 'contact', contact,
          'total_value', total_value, 'discount_amount', discount_amount, 'amount_collected', amount_collected,
          'outstanding_balance', outstanding_balance, 'payment_status', payment_status, 'payment_method', payment_method,
          'status', status, 'booking_channel', booking_channel, 'flight_date', flight_date,
          'seller_id', seller_id, 'seller', seller_name, 'supervisor', assigned_supervisor_name, 'quick_sale', coalesce(is_quick_sale, false)) as r
        from g order by created_date desc limit lim offset off) page), '[]'::jsonb)
  ) into result;

  return result;
end $$;

revoke execute on function public.sales_report(timestamptz, timestamptz, text, text, text, text, text, boolean, integer, integer) from public, anon;
grant execute on function public.sales_report(timestamptz, timestamptz, text, text, text, text, text, boolean, integer, integer) to authenticated, service_role;


-- Customers by date and time: the list can now be narrowed to people who bought in a window (down to the minute), and shows when each
-- one last bought. Customer totals stay lifetime totals. Replaces the earlier five-argument version.
drop function if exists public.crm_customers(text, text, text, integer, integer);
create function public.crm_customers(
  p_search text default '', p_segment text default 'all', p_sort text default 'recent',
  p_limit integer default 50, p_offset integer default 0,
  p_from timestamptz default null, p_to timestamptz default null
) returns table (
  id uuid, full_name text, phone text, email text, user_id text, tags text[], marketing_consent boolean,
  bookings_count bigint, completed_count bigint, booked_value numeric, collected numeric, outstanding numeric,
  first_flight text, last_flight text, segment text, total_count bigint, last_booked_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
declare
  term text := btrim(coalesce(p_search, ''));
  digits text := ltrim(regexp_replace(term, '\D', '', 'g'), '0');
  lapsed_before text := to_char(current_date - 180, 'YYYY-MM-DD');
begin
  if not public.has_permission('customers.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  with agg as (
    select c.id, c.full_name, c.phone, c.email, c.user_id, c.tags, c.marketing_consent,
      count(b.id) filter (where b.status <> 'cancelled') as bookings_count,
      count(b.id) filter (where b.status = 'completed') as completed_count,
      coalesce(sum(b.total_value) filter (where b.status not in ('cancelled', 'no_show')), 0) as booked_value,
      coalesce(sum(b.amount_collected) filter (where b.status <> 'cancelled'), 0) as collected,
      coalesce(sum(b.outstanding_balance) filter (where b.status not in ('cancelled', 'no_show')), 0) as outstanding,
      min(b.flight_date) filter (where b.status <> 'cancelled') as first_flight,
      max(b.flight_date) filter (where b.status <> 'cancelled') as last_flight,
      max(b.created_date) filter (where b.status <> 'cancelled') as last_booked_at,
      bool_or(b.status <> 'cancelled' and (p_from is null or b.created_date >= p_from) and (p_to is null or b.created_date <= p_to)) as in_window,
      c.created_date
    from public.customers c
    left join public.bookings b on b.customer_id = c.id
    where c.erased_at is null
      and (term = ''
           or c.full_name ilike '%' || term || '%'
           or c.email ilike '%' || term || '%'
           or (length(digits) >= 3 and c.phone_key like '%' || digits || '%'))
    group by c.id
  ), labelled as (
    select a.*, case
        when 'vip' = any (a.tags) then 'vip'
        when a.bookings_count = 0 then 'new'
        when a.last_flight < lapsed_before then 'lapsed'
        when a.bookings_count >= 2 then 'returning'
        else 'new'
      end as segment
    from agg a
  )
  select l.id, l.full_name, l.phone, l.email, l.user_id, l.tags, l.marketing_consent,
         l.bookings_count, l.completed_count, l.booked_value, l.collected, l.outstanding,
         l.first_flight, l.last_flight, l.segment, count(*) over () as total_count, l.last_booked_at
  from labelled l
  where (p_segment = 'all' or l.segment = p_segment)
    and ((p_from is null and p_to is null) or coalesce(l.in_window, false))
  order by
    case when p_sort = 'value' then l.collected end desc nulls last,
    case when p_sort = 'bookings' then l.bookings_count end desc nulls last,
    case when p_sort = 'name' then lower(l.full_name) end asc,
    case when p_sort = 'recent_sale' then l.last_booked_at end desc nulls last,
    l.last_flight desc nulls last, l.created_date desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

revoke all on function public.crm_customers(text, text, text, integer, integer, timestamptz, timestamptz) from public, anon;
grant execute on function public.crm_customers(text, text, text, integer, integer, timestamptz, timestamptz) to authenticated;

-- Every sale gets a customer record. Until now a sale with no phone number and no website account was saved without a customer
-- (nothing to recognise them by). Now such a sale is matched on the email when there is one, and otherwise gets its own customer
-- record under the passenger's name ("Walk-in customer" when no name was taken), so the Customers list covers every sale.
create or replace function public.bookings_link_customer() returns trigger
language plpgsql security definer set search_path = public as $$
declare cid uuid; nm text; em text;
begin
  if new.customer_id is null then
    new.customer_id := public.link_customer(new.passenger_user_id, new.passengers -> 0 ->> 'name', new.contact);
  end if;
  if new.customer_id is null then
    nm := btrim(coalesce(new.passengers -> 0 ->> 'name', ''));
    em := lower(btrim(coalesce(new.contact_email, '')));
    if em <> '' then
      select id into cid from public.customers where lower(email) = em and erased_at is null order by created_date limit 1;
    end if;
    if cid is null then
      insert into public.customers (full_name, phone, email) values (coalesce(nullif(nm, ''), 'Walk-in customer'), '', em) returning id into cid;
    end if;
    new.customer_id := cid;
  end if;
  return new;
end $$;
revoke execute on function public.bookings_link_customer() from public, anon;
