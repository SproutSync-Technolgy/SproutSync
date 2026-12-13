set local lock_timeout='5s';

-- No factor details or arbitrary subject lookups are exposed to clients.
create function public.session_assured() returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and (
    coalesce(auth.jwt()->>'aal','')='aal2'
    or not exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified')
  )
$$;
revoke all on function public.session_assured() from public, anon, authenticated;

create or replace function public.current_profile_id() returns integer
language sql stable security definer set search_path='' as $$
  select id from public.users
  where google_subject=auth.uid()::text and is_active and public.session_assured()
$$;

alter function public.ensure_profile() rename to ensure_assured_profile;
revoke execute on function public.ensure_assured_profile() from public,anon,authenticated;
create function public.ensure_profile() returns public.users
language plpgsql security definer set search_path='' as $$
begin
  if not public.session_assured() then
    raise exception using errcode='42501',message='Verify your authenticator code before opening the workspace';
  end if;
  return public.ensure_assured_profile();
end $$;
revoke all on function public.ensure_profile() from public,anon;
grant execute on function public.ensure_profile() to authenticated;
notify pgrst,'reload schema';
