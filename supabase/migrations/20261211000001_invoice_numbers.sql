-- Invoice numbers for desk sales: AAG-001, AAG-002, AAG-003 and so on, in the order invoices are issued.
-- A booking keeps the number it was given (sending the invoice again never changes it). Safe to run more than once.

create sequence if not exists public.invoice_number_seq start 1;

alter table public.bookings add column if not exists invoice_number text;
create unique index if not exists bookings_invoice_number_idx on public.bookings (invoice_number) where invoice_number is not null;

-- Gives the booking its invoice number the first time it is asked for, and the same number every time after.
create or replace function public.assign_invoice_number(p_booking_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  n text;
begin
  update public.bookings
     set invoice_number = 'AAG-' || lpad(nextval('public.invoice_number_seq')::text, 3, '0')
   where id = p_booking_id and invoice_number is null
  returning invoice_number into n;
  if n is null then
    select invoice_number into n from public.bookings where id = p_booking_id;
  end if;
  return n;
end $$;

revoke execute on function public.assign_invoice_number(uuid) from public, anon, authenticated;
grant execute on function public.assign_invoice_number(uuid) to service_role;
