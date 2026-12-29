-- Housekeeping from the system audit: functions the website never needs a visitor to call are closed to visitors.
--   * Helper functions (who is this person, is this month closed, what shift is this moment in, may I open this file) are for signed-in
--     staff and the server only. They were callable by anyone with the public key.
--   * Trigger functions run by themselves when a row changes; nobody needs permission to call them directly.
-- Also adds indexes for the lookups the daily screens do most (a booking's flight date and status, payments by time), so they stay
-- fast as the history grows.
--
-- get_public_settings and app_role stay open: the public pages need the first, and the second only reads the caller's own role.
-- Safe to run more than once.

do $$
declare f text;
begin
  foreach f in array array[
    'public.can_read_private_file(text)', 'public.current_staff_name()', 'public.is_period_closed(date)',
    'public.staff_role_of(uuid)', 'public.shift_kind(timestamptz)', 'public.shift_period(timestamptz)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;

  foreach f in array array[
    'public.audit_row()', 'public.bookings_release_discount()', 'public.customer_notes_guard()', 'public.expenses_guard()',
    'public.handle_new_user()', 'public.profiles_guard()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

create index if not exists bookings_flight_date_idx on public.bookings (flight_date);
create index if not exists bookings_status_idx on public.bookings (status);
create index if not exists payments_created_idx on public.payments (created_date);
