-- Visitors (the public key) may call only the functions meant for them. A new security-definer function that is left open to
-- everyone fails here, so it is closed or added to the list on purpose.
do $$
declare open_fns text;
begin
  select string_agg(p.proname, ', ' order by p.proname) into open_fns
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('get_public_settings', 'app_role');
  if open_fns is not null then raise exception 'FAIL functions callable by visitors: %', open_fns; end if;
  raise notice 'ok   only the public-settings and role helpers are open to visitors';
end $$;
