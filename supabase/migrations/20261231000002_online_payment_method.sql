-- "Online booking" as a way a sale is paid, next to Cash, Mobile Money, Card and Corporate Account.
-- It is recorded exactly like the others (booking, payment ledger, books, shift report), shown separately in the money-received
-- figures, and in the books it sits with the bank account (1030) because online payments settle into the bank.
-- Safe to run more than once.

alter table public.bookings drop constraint if exists bookings_payment_method_check;
alter table public.bookings add constraint bookings_payment_method_check
  check (payment_method in ('cash', 'mobile_money', 'card', 'corporate_account', 'online'));

alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check
  check (method in ('cash', 'mobile_money', 'card', 'corporate_account', 'online'));

alter table public.shift_reports drop constraint if exists shift_reports_porter_payment_method_check;
alter table public.shift_reports add constraint shift_reports_porter_payment_method_check
  check (porter_payment_method in ('pos', 'cash', 'momo', 'account', 'online'));

create or replace function public.gl_money_account(p_method text) returns text
language sql immutable as $$
  select case p_method
    when 'cash' then '1000' when 'mobile_money' then '1010' when 'card' then '1020'
    when 'corporate_account' then '1100' when 'bank_transfer' then '1030' when 'online' then '1030' else '1000' end
$$;

-- The three functions that list the allowed methods are changed in place (so nothing else in them can drift from what is live):
-- recording a payment, recording a refund/adjustment, and building a shift report (which must not count online money as cash).
do $$
declare fn regprocedure; def text; patched text;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('record_payment_internal', 'record_adjustment')
  loop
    def := pg_get_functiondef(fn);
    if position('''online''' in def) = 0 then
      patched := replace(def, '''corporate_account'')', '''corporate_account'', ''online'')');
      if patched = def then raise exception 'could not add the online method to %', fn; end if;
      execute patched;
    end if;
  end loop;

  for fn in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'build_shift_report'
  loop
    def := pg_get_functiondef(fn);
    if position('''online''' in def) = 0 then
      patched := replace(def, 'when ''corporate_account'' then ''account''', 'when ''corporate_account'' then ''account'' when ''online'' then ''online''');
      if patched = def then raise exception 'could not add the online method to %', fn; end if;
      execute patched;
    end if;
  end loop;
end $$;
