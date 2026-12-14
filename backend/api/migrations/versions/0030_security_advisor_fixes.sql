set local lock_timeout = '5s';

-- Revoke unnecessary EXECUTE grants from client roles on internal trigger helpers.
do $migration$
declare
  entry regprocedure;
begin
  for entry in
    select p.oid::regprocedure
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'sync_evaluator_access_identity',
        'sync_user_evaluator_grants',
        'record_workspace_activity',
        'record_evaluator_access_activity'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', entry);
  end loop;
end $migration$;

notify pgrst, 'reload schema';
