set local lock_timeout = '5s';

-- Additive phone and SMS OTP columns for Grower (operator) registration.
alter table public.users
  add column if not exists phone_e164 varchar(20),
  add column if not exists phone_verified_at timestamptz,
  add column if not exists sms_verification_code_hash varchar(64),
  add column if not exists sms_verification_expires_at timestamptz,
  add column if not exists sms_verification_attempts integer not null default 0,
  add column if not exists sms_verification_last_sent_at timestamptz,
  add column if not exists sms_verification_locked_until timestamptz;

do $migration$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'users_phone_e164_ph_check'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_phone_e164_ph_check
      check (phone_e164 is null or phone_e164 ~ '^\+639[0-9]{9}$');
  end if;
end $migration$;

create index if not exists ix_users_phone_e164 on public.users(phone_e164);

-- Preserve honest SMS-only vs Email-verified distinction:
-- Do not falsely stamp onboarding_email_verified_at when a grower verified via SMS OTP.
create or replace function public.ensure_assured_profile() returns public.users
language plpgsql security definer set search_path = '' as $$
declare
  account auth.users;
  result public.users;
  provider text;
  given_name text;
  family_name text;
  full_name_value text;
begin
  select * into account from auth.users where id = auth.uid();
  if account.id is null or account.email_confirmed_at is null then
    raise exception 'Verify your email or mobile number before continuing';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(lower(account.email), 0));
  provider := case when (account.raw_app_meta_data->'providers') ? 'google' then 'google' else 'email' end;
  select * into result from public.users where google_subject = account.id::text;
  if result.id is null then
    select * into result from public.users where lower(email) = lower(account.email);
    if result.id is not null then
      raise exception using errcode = '42501', message = 'This email already belongs to another authentication identity. Contact support.';
    else
      insert into public.users(google_subject, email, display_name, role, is_active)
      values(account.id::text, lower(account.email), '', 'pending', true)
      returning * into result;
    end if;
  end if;
  if not result.is_active then
    raise exception 'Your account is inactive';
  end if;
  if not result.profile_complete and provider = 'google' then
    full_name_value := coalesce(nullif(account.raw_user_meta_data->>'full_name', ''), nullif(account.raw_user_meta_data->>'name', ''), '');
    given_name := coalesce(nullif(account.raw_user_meta_data->>'given_name', ''), nullif(account.raw_user_meta_data->>'first_name', ''), split_part(full_name_value, ' ', 1));
    family_name := coalesce(nullif(account.raw_user_meta_data->>'family_name', ''), nullif(account.raw_user_meta_data->>'last_name', ''), nullif(trim(substr(full_name_value, length(given_name) + 1)), ''), '');
    update public.users set
      registration_provider = 'google',
      first_name = case when first_name = '' then left(given_name, 80) else first_name end,
      last_name = case when last_name = '' then left(family_name, 80) else last_name end,
      display_name = case when display_name = '' then left(full_name_value, 200) else display_name end,
      avatar_url = coalesce(avatar_url, account.raw_user_meta_data->>'avatar_url', account.raw_user_meta_data->>'picture'),
      onboarding_email_verified_at = coalesce(onboarding_email_verified_at, now())
    where id = result.id
    returning * into result;
  end if;
  if provider = 'google'
     or (
       result.phone_verified_at is null
       and (
         provider = 'email'
         or exists(
           select 1
           from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) method
           where method->>'method' = 'otp'
         )
       )
     ) then
    update public.users
    set onboarding_email_verified_at = coalesce(onboarding_email_verified_at, now())
    where id = result.id
    returning * into result;
  end if;
  return result;
end $$;

revoke execute on function public.ensure_assured_profile() from public, anon, authenticated;
notify pgrst, 'reload schema';
