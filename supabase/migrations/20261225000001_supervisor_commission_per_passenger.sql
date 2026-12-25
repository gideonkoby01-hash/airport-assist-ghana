-- The supervisor's meet and assist commission is per passenger: the Supervisor commission setting (GHS 50 by default) times the
-- number of passengers on the booking. A meet and assist for 3 passengers earns 3 x 50 = GHS 150.
--   * It applies to commissions added from now on (when a payment is recorded, or a supervisor is assigned to a booking that was
--     already paid). Commissions already recorded are not changed.
--   * If the number of passengers on an open booking is changed, its commission follows (unless the shift report is filed).
-- Safe to run more than once.

create or replace function public.apply_supervisor_commission() returns trigger
language plpgsql security definer set search_path = public as $$
declare b public.bookings; who text; rate numeric;
begin
  if new.entry_type is distinct from 'payment' then return new; end if;
  select * into b from public.bookings where id::text = new.booking_id for update;
  if not found or public.is_porter_service(b.package_code) or b.status in ('cancelled', 'no_show')
     or b.supervisor_commission > 0 or b.supervisor_commission_locked then return new; end if;
  who := coalesce(b.assigned_supervisor_id,
                  (select p.id::text from public.profiles p where p.id::text = new.recorded_by_id and p.role = 'supervisor'));
  if who is null then return new; end if;
  select coalesce((select nullif(value, '')::numeric from public.app_settings where key = 'supervisor_commission_per_signup'), 50) into rate;
  if rate is null or rate <= 0 then return new; end if;
  update public.bookings set supervisor_commission = round(rate * greatest(coalesce(b.num_passengers, 1), 1), 2),
         supervisor_commission_at = new.created_date, supervisor_commission_by = who
  where id = b.id;
  return new;
end $$;

create or replace function public.apply_commission_on_assignment() returns trigger
language plpgsql security definer set search_path = public as $$
declare rate numeric;
begin
  if new.assigned_supervisor_id is null or new.assigned_supervisor_id is not distinct from old.assigned_supervisor_id then return new; end if;
  if new.supervisor_commission > 0 or new.supervisor_commission_locked or new.status in ('cancelled', 'no_show')
     or public.is_porter_service(new.package_code) then return new; end if;
  if not exists (select 1 from public.payments p where p.booking_id = new.id::text and p.entry_type = 'payment' and p.provider is not null) then return new; end if;
  select coalesce((select nullif(value, '')::numeric from public.app_settings where key = 'supervisor_commission_per_signup'), 50) into rate;
  if rate is null or rate <= 0 then return new; end if;
  new.supervisor_commission := round(rate * greatest(coalesce(new.num_passengers, 1), 1), 2);
  new.supervisor_commission_at := now();
  new.supervisor_commission_by := new.assigned_supervisor_id;
  return new;
end $$;

-- A change to the number of passengers on a booking that already has its commission moves the commission with it.
create or replace function public.commission_follows_passengers() returns trigger
language plpgsql security definer set search_path = public as $$
declare rate numeric;
begin
  if new.num_passengers is not distinct from old.num_passengers or old.supervisor_commission <= 0 or old.supervisor_commission_locked
     or new.status in ('cancelled', 'no_show') then return new; end if;
  select coalesce((select nullif(value, '')::numeric from public.app_settings where key = 'supervisor_commission_per_signup'), 50) into rate;
  if rate is null or rate <= 0 then return new; end if;
  new.supervisor_commission := round(rate * greatest(coalesce(new.num_passengers, 1), 1), 2);
  return new;
end $$;
revoke execute on function public.commission_follows_passengers() from public, anon, authenticated;
drop trigger if exists bookings_commission_follows_passengers on public.bookings;
create trigger bookings_commission_follows_passengers before update of num_passengers on public.bookings
  for each row execute function public.commission_follows_passengers();
