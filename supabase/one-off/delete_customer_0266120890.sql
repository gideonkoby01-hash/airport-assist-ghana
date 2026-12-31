-- COMPLETELY DELETE ONE CUSTOMER AND EVERY BOOKING TIED TO THEM. THIS CANNOT BE UNDONE.
-- Customer: the "Walk-in" with phone 0266120890. Deletes the customer, their notes, all of their bookings and everything attached to
-- those bookings: payments, online payment attempts, ratings, discount uses (the discount codes' use counts are recounted),
-- notifications, and email and text logs about them. NOT touched: other customers, shift reports and payout records already
-- written, and the System logs (they keep a record that rows were changed). Stops, deleting nothing, unless exactly one customer
-- has that phone number. Runs as one step.
begin;

create temp table _gone_customer on commit drop as
  select id from public.customers where phone_key = public.normalise_phone('0266120890');
create temp table _gone_bookings on commit drop as
  select id from public.bookings where customer_id in (select id from _gone_customer);

do $$
begin
  if (select count(*) from _gone_customer) <> 1 then
    raise exception 'Stopped: expected exactly one customer with that phone number, found %. Nothing was deleted.', (select count(*) from _gone_customer);
  end if;
end $$;

alter table public.bookings disable trigger user;
alter table public.customers disable trigger user;
alter table public.customer_notes disable trigger user;
alter table public.payments disable trigger user;
alter table public.payment_attempts disable trigger user;
alter table public.booking_ratings disable trigger user;
alter table public.discount_redemptions disable trigger user;
alter table public.discount_codes disable trigger user;
alter table public.notifications disable trigger user;
alter table public.email_deliveries disable trigger user;
alter table public.sms_deliveries disable trigger user;

delete from public.payment_attempts where booking_id in (select id from _gone_bookings);
delete from public.payments where booking_id in (select id::text from _gone_bookings);
delete from public.booking_ratings where booking_id in (select id::text from _gone_bookings);
delete from public.discount_redemptions where booking_id in (select id::text from _gone_bookings);
delete from public.notifications where booking_id in (select id::text from _gone_bookings);
delete from public.email_deliveries where related_entity_id in (select id::text from _gone_bookings);
delete from public.sms_deliveries where related_entity_id in (select id::text from _gone_bookings);
delete from public.bookings where id in (select id from _gone_bookings);
delete from public.customer_notes where customer_id in (select id from _gone_customer);
delete from public.customers where id in (select id from _gone_customer);

update public.discount_codes d set
  redemption_count = coalesce((select count(*) from public.discount_redemptions r where r.discount_code_id = d.id::text and r.released_at is null), 0),
  total_discount_granted = coalesce((select sum(r.discount_amount) from public.discount_redemptions r where r.discount_code_id = d.id::text and r.released_at is null), 0);

alter table public.bookings enable trigger user;
alter table public.customers enable trigger user;
alter table public.customer_notes enable trigger user;
alter table public.payments enable trigger user;
alter table public.payment_attempts enable trigger user;
alter table public.booking_ratings enable trigger user;
alter table public.discount_redemptions enable trigger user;
alter table public.discount_codes enable trigger user;
alter table public.notifications enable trigger user;
alter table public.email_deliveries enable trigger user;
alter table public.sms_deliveries enable trigger user;

insert into public.audit_log (actor_role, action, table_name, after)
values ('sql_editor', 'CUSTOMER_DELETED', 'customers', jsonb_build_object('note', 'One customer (phone 0266120890) and all of their bookings were deleted.', 'bookings_deleted', (select count(*) from _gone_bookings)));

commit;

select 'LEFT' as what,
       (select count(*) from public.customers where phone_key = public.normalise_phone('0266120890')) as that_customer,
       (select count(*) from public.bookings) as bookings_remaining,
       (select count(*) from public.customers) as customers_remaining;
