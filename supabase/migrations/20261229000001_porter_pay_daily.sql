-- Porters are paid for the whole day: the morning and night shifts are added together, so one payment settles the day.
-- pay_porter with no shift pays what is still owed for the whole day (everything paid for that day, whichever shift it was
-- filed under, counts). Giving a shift still pays only that shift. Safe to run more than once.

drop function if exists public.pay_porter(text, date, text);

create or replace function public.pay_porter(p_porter_key text, p_date date, p_shift text default null) returns public.porter_payouts
language plpgsql security definer set search_path = public as $$
declare r record; row public.porter_payouts; payer text;
begin
  if not public.has_permission('porter_pay.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_shift is not null and p_shift not in ('morning', 'night') then raise exception 'invalid_shift' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('porter_pay:' || p_porter_key || ':' || p_date::text));
  select * into r from public.porter_earnings(p_date, p_shift) e where e.porter_key = p_porter_key;
  if not found or r.balance <= 0 then raise exception 'nothing_due' using errcode = 'P0001'; end if;
  select coalesce(nullif(full_name, ''), email) into payer from public.profiles where id = auth.uid();
  insert into public.porter_payouts (porter_key, porter_name, pay_date, shift, passengers, amount, paid_by_id, paid_by_name)
  values (r.porter_key, r.porter_name, p_date, p_shift, r.passengers, r.balance, auth.uid()::text, payer)
  returning * into row;
  return row;
end $$;

revoke all on function public.pay_porter(text, date, text) from public, anon;
grant execute on function public.pay_porter(text, date, text) to authenticated;
