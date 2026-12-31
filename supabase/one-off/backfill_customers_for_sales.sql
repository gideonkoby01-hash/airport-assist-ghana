-- GIVE EVERY OLD SALE A CUSTOMER RECORD.
-- From now on every new sale gets a customer automatically. This does the same for sales already in the system that have none
-- (a sale with no phone number and no website account used to be saved without a customer).
-- For each such sale, oldest first: the same phone number joins the existing customer; otherwise the same email joins the existing
-- customer; otherwise a new customer is made under the passenger's name ("Walk-in customer" when no name was taken). New customers
-- are dated from their first sale. Only the link on the sale changes: no amounts, status, commission or dates on any booking are
-- touched. Cancelled sales are linked too (they are still recorded). Safe to run more than once: a sale that has a customer is skipped.
-- Run it in the Supabase SQL Editor. The last lines show what it did.
begin;

create temp table _customers_before on commit drop as select id from public.customers;
create temp table _todo on commit drop as select count(*)::int as n from public.bookings where customer_id is null;

-- Keep the booking triggers (commission, status rules, "last changed") from reacting to a link-only change. The audit trigger stays on.
alter table public.bookings disable trigger bookings_touch;
alter table public.bookings disable trigger bookings_status_guard;
alter table public.bookings disable trigger bookings_release_discount;
alter table public.bookings disable trigger bookings_drop_commission_on_close;
alter table public.bookings disable trigger bookings_commission_on_assignment;
alter table public.bookings disable trigger bookings_commission_follows_passengers;

do $$
declare b record; cid uuid; nm text; em text;
begin
  for b in
    select id, passenger_user_id, passengers, contact, contact_email
    from public.bookings where customer_id is null order by created_date, id
  loop
    cid := public.link_customer(b.passenger_user_id, b.passengers -> 0 ->> 'name', b.contact);   -- same phone / same account
    if cid is null then
      nm := btrim(coalesce(b.passengers -> 0 ->> 'name', ''));
      em := lower(btrim(coalesce(b.contact_email, '')));
      if em <> '' then
        select id into cid from public.customers where lower(email) = em and erased_at is null order by created_date limit 1;
      end if;
      if cid is null then
        insert into public.customers (full_name, phone, email) values (coalesce(nullif(nm, ''), 'Walk-in customer'), '', em) returning id into cid;
      end if;
    end if;
    update public.bookings set customer_id = cid where id = b.id;
  end loop;
end $$;

alter table public.bookings enable trigger bookings_touch;
alter table public.bookings enable trigger bookings_status_guard;
alter table public.bookings enable trigger bookings_release_discount;
alter table public.bookings enable trigger bookings_drop_commission_on_close;
alter table public.bookings enable trigger bookings_commission_on_assignment;
alter table public.bookings enable trigger bookings_commission_follows_passengers;

-- A customer made by this script is dated from their first sale, not from today.
update public.customers c set created_date = m.first_sale
from (select customer_id, min(created_date) as first_sale from public.bookings where customer_id is not null group by customer_id) m
where c.id = m.customer_id and c.id not in (select id from _customers_before) and m.first_sale < c.created_date;

select (select n from _todo) as sales_that_had_no_customer,
       (select count(*) from public.bookings where customer_id is null) as sales_still_without_customer,
       (select count(*) from public.customers where id not in (select id from _customers_before)) as new_customers_made,
       (select count(*) from public.customers) as customers_now;

commit;
