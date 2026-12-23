-- More than one super admin: a super admin can make another admin a super admin too.
--   * Every super admin has the same protection: nobody can disable, erase, demote or change the role of one, other admins included.
--   * Only a super admin can make another one (an ordinary admin cannot), and only from an active admin account.
--   * Making another super admin never takes anything from the existing ones.
--   * transfer_super_admin still hands the role over: a signed-in super admin gives it to someone else and steps down (the other
--     super admins are not touched); run from the Supabase SQL Editor it makes that person the only super admin (recovery).
-- Safe to run more than once.

drop index if exists public.profiles_one_super_admin;

create or replace function public.grant_super_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare target uuid;
begin
  if auth.uid() is not null and not exists (select 1 from public.profiles where id = auth.uid() and is_super_admin) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select id into target from public.profiles where lower(email) = lower(btrim(p_email)) and role = 'admin' and not disabled;
  if not found then raise exception 'not_an_active_admin' using errcode = 'P0001'; end if;
  perform set_config('app.super_admin_transfer', 'on', true);
  update public.profiles set is_super_admin = true where id = target and not is_super_admin;
  perform set_config('app.super_admin_transfer', 'off', true);
end $$;
revoke all on function public.grant_super_admin(text) from public, anon;
grant execute on function public.grant_super_admin(text) to authenticated;

create or replace function public.transfer_super_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare target uuid;
begin
  if auth.uid() is not null and not exists (select 1 from public.profiles where id = auth.uid() and is_super_admin) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select id into target from public.profiles where lower(email) = lower(btrim(p_email)) and role = 'admin' and not disabled;
  if not found then raise exception 'not_an_active_admin' using errcode = 'P0001'; end if;
  perform set_config('app.super_admin_transfer', 'on', true);
  if auth.uid() is null then
    update public.profiles set is_super_admin = false where is_super_admin and id <> target;   -- the database owner resets it
  elsif auth.uid() <> target then
    update public.profiles set is_super_admin = false where id = auth.uid();                    -- a super admin steps down
  end if;
  update public.profiles set is_super_admin = true where id = target and not is_super_admin;
  perform set_config('app.super_admin_transfer', 'off', true);
end $$;
revoke all on function public.transfer_super_admin(text) from public, anon;
grant execute on function public.transfer_super_admin(text) to authenticated;
