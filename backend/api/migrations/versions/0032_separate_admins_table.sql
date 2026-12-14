set local lock_timeout = '5s';

-- 1. Dedicated table for Administrators only. All other roles remain in public.users.
create table if not exists public.admins (
  id bigserial primary key,
  auth_user_id text not null unique,
  email varchar(320) not null unique,
  display_name varchar(200) not null default '',
  first_name varchar(80) not null default '',
  last_name varchar(80) not null default '',
  organization varchar(160) not null default 'SproutSync Administration',
  phone varchar(40) not null default '',
  avatar_url varchar(1000),
  admin_level varchar(32) not null default 'admin' check (admin_level in ('admin', 'superadmin')),
  is_active boolean not null default true,
  mfa_enrolled_at timestamptz,
  invited_by bigint references public.admins(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ix_admins_auth_user_id on public.admins(auth_user_id);
create index if not exists ix_admins_email on public.admins(email);

alter table public.admins enable row level security;
revoke all on public.admins from public, anon, authenticated;

-- 2. Dedicated admin alert receipts table (keeps alert_receipts PK scoped to public.users).
create table if not exists public.admin_alert_receipts (
  recipient_admin_id bigint not null references public.admins(id) on delete cascade,
  alert_id integer not null references public.alerts(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (recipient_admin_id, alert_id)
);

alter table public.admin_alert_receipts enable row level security;
revoke all on public.admin_alert_receipts from public, anon, authenticated;

-- 3. Add nullable admin-actor / admin-recipient FKs so admins never need a row in public.users.
alter table public.activity_logs
  alter column owner_id drop not null,
  add column if not exists actor_admin_id bigint references public.admins(id) on delete set null;

alter table public.store_moderation
  alter column actor_id drop not null,
  add column if not exists actor_admin_id bigint references public.admins(id) on delete restrict;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'store_moderation_single_actor_check'
      and conrelid = 'public.store_moderation'::regclass
  ) then
    alter table public.store_moderation
      add constraint store_moderation_single_actor_check
      check ((actor_id is not null) <> (actor_admin_id is not null));
  end if;
end $migration$;

alter table public.devices
  add column if not exists granted_by_admin_id bigint references public.admins(id) on delete set null;

alter table public.evaluator_access
  add column if not exists granted_by_admin_id bigint references public.admins(id) on delete set null;

alter table public.workspace_notices
  alter column recipient_id drop not null,
  add column if not exists recipient_admin_id bigint references public.admins(id) on delete cascade;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'workspace_notices_single_recipient_check'
      and conrelid = 'public.workspace_notices'::regclass
  ) then
    alter table public.workspace_notices
      add constraint workspace_notices_single_recipient_check
      check ((recipient_id is not null) <> (recipient_admin_id is not null));
  end if;
end $migration$;

create index if not exists workspace_admin_inbox
  on public.workspace_notices(recipient_admin_id, created_at desc, id desc);

alter table public.workflow_records
  alter column owner_id drop not null,
  add column if not exists owner_admin_id bigint references public.admins(id) on delete restrict;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'workflow_records_single_owner_check'
      and conrelid = 'public.workflow_records'::regclass
  ) then
    alter table public.workflow_records
      add constraint workflow_records_single_owner_check
      check ((owner_id is not null) <> (owner_admin_id is not null));
  end if;
end $migration$;

-- 4. Migrate existing admin/superadmin accounts from public.users into public.admins.
insert into public.admins (
  auth_user_id, email, display_name, first_name, last_name,
  organization, phone, avatar_url, admin_level, is_active, created_at, updated_at
)
select
  u.google_subject,
  lower(trim(u.email)),
  coalesce(u.display_name, ''),
  coalesce(u.first_name, ''),
  coalesce(u.last_name, ''),
  coalesce(nullif(u.organization, ''), 'SproutSync Administration'),
  coalesce(u.phone, ''),
  u.avatar_url,
  case when u.role = 'superadmin' then 'superadmin' else 'admin' end,
  u.is_active,
  coalesce(u.created_at, now()),
  coalesce(u.updated_at, now())
from public.users u
where u.role in ('admin', 'superadmin')
on conflict (auth_user_id) do nothing;

-- 5. Backfill admin-authored foreign keys before removing migrated admin rows from public.users.
update public.activity_logs l
set actor_admin_id = a.id,
    actor_id = null
from public.users u
join public.admins a on a.auth_user_id = u.google_subject
where l.actor_id = u.id
  and u.role in ('admin', 'superadmin');

update public.activity_logs l
set owner_id = null
from public.users u
where l.owner_id = u.id
  and u.role in ('admin', 'superadmin');

update public.store_moderation m
set actor_admin_id = a.id,
    actor_id = null
from public.users u
join public.admins a on a.auth_user_id = u.google_subject
where m.actor_id = u.id
  and u.role in ('admin', 'superadmin');

update public.devices d
set granted_by_admin_id = a.id,
    granted_by = null
from public.users u
join public.admins a on a.auth_user_id = u.google_subject
where d.granted_by = u.id
  and u.role in ('admin', 'superadmin');

update public.evaluator_access e
set granted_by_admin_id = a.id,
    granted_by = null
from public.users u
join public.admins a on a.auth_user_id = u.google_subject
where e.granted_by = u.id
  and u.role in ('admin', 'superadmin');

update public.workspace_notices n
set recipient_admin_id = a.id,
    recipient_id = null
from public.users u
join public.admins a on a.auth_user_id = u.google_subject
where n.recipient_id = u.id
  and u.role in ('admin', 'superadmin');

insert into public.admin_alert_receipts (recipient_admin_id, alert_id, read_at)
select a.id, r.alert_id, r.read_at
from public.alert_receipts r
join public.users u on u.id = r.recipient_id
join public.admins a on a.auth_user_id = u.google_subject
where u.role in ('admin', 'superadmin')
on conflict (recipient_admin_id, alert_id) do nothing;

delete from public.alert_receipts r
using public.users u
where r.recipient_id = u.id
  and u.role in ('admin', 'superadmin');

delete from public.notification_preferences np
using public.users u
where np.user_id = u.id
  and u.role in ('admin', 'superadmin');

delete from public.sessions s
using public.users u
where s.user_id = u.id
  and u.role in ('admin', 'superadmin');

-- Remove migrated admin rows from public.users when no operational history references them;
-- if a legacy admin owns operational rows, deactivate & demote its users row to operator so no FK fails.
delete from public.users u
where u.role in ('admin', 'superadmin')
  and not exists (select 1 from public.batches b where b.owner_id = u.id)
  and not exists (select 1 from public.devices d where d.owner_id = u.id)
  and not exists (select 1 from public.alerts al where al.owner_id = u.id)
  and not exists (select 1 from public.telemetry_readings tr where tr.owner_id = u.id)
  and not exists (select 1 from public.trays ty where ty.owner_id = u.id)
  and not exists (select 1 from public.watering_events we where we.owner_id = u.id)
  and not exists (select 1 from public.irrigation_schedules isc where isc.owner_id = u.id)
  and not exists (select 1 from public.evidence_records er where er.owner_id = u.id)
  and not exists (select 1 from public.maintenance_records mr where mr.owner_id = u.id)
  and not exists (select 1 from public.evaluations ev where ev.evaluator_id = u.id)
  and not exists (select 1 from public.evaluator_access ea where ea.owner_id = u.id or ea.evaluator_id = u.id)
  and not exists (select 1 from public.access_requests ar where ar.operator_id = u.id or ar.evaluator_id = u.id)
  and not exists (select 1 from public.store_listings sl where sl.owner_id = u.id)
  and not exists (select 1 from public.workflow_records wr where wr.owner_id = u.id or wr.assignee_id = u.id);

update public.users
set role = 'operator',
    is_active = false,
    updated_at = now()
where role in ('admin', 'superadmin');

-- 6. Enforce DB-level boundary: public.users can NEVER hold admin or superadmin roles again.
do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'users_non_admin_role_check'
      and conrelid = 'public.users'::regclass
  ) then
    alter table public.users
      add constraint users_non_admin_role_check
      check (role in ('operator', 'evaluator', 'pending', 'guest'));
  end if;
end $migration$;

-- 7. Cut over RLS helpers and admin RPCs to query public.admins with mandatory aal2.
create or replace function public.current_admin_id() returns bigint
language sql stable security definer set search_path = '' as $$
  select id
  from public.admins
  where auth_user_id = auth.uid()::text
    and is_active
    and coalesce(auth.jwt()->>'aal', '') = 'aal2'
$$;
revoke all on function public.current_admin_id() from public, anon, authenticated;

create or replace function public.is_superadmin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_admin_id() is not null
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_admin_id() is not null
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.can_view_owner(target integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_superadmin()
  or exists (
    select 1
    from public.users u
    where u.id = public.current_profile_id()
      and u.is_active
      and (
        (u.role = 'operator' and u.id = target)
        or (u.role = 'evaluator' and exists (
          select 1
          from public.evaluator_access a
          where a.owner_id = target
            and (a.evaluator_id = u.id or (a.evaluator_id is null and lower(a.evaluator_email) = lower(u.email)))
        ))
      )
  )
$$;

-- Dedicated Admin Console profile RPC (never touches public.users, never auto-provisions).
create or replace function public.ensure_admin_profile() returns public.admins
language plpgsql security definer set search_path = '' as $$
declare
  admin_row public.admins;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  select * into admin_row
  from public.admins
  where auth_user_id = auth.uid()::text
    and is_active;
  if admin_row.id is null then
    raise exception using errcode = '42501', message = 'Administrator access required';
  end if;
  if coalesce(auth.jwt()->>'aal', '') <> 'aal2' then
    if exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') then
      raise exception using errcode = '42501', message = 'Verify your authenticator code before opening the workspace';
    else
      raise exception using errcode = '42501', message = 'Enroll your authenticator app before opening the admin console';
    end if;
  end if;
  return admin_row;
end $$;
revoke all on function public.ensure_admin_profile() from public, anon;
grant execute on function public.ensure_admin_profile() to authenticated;

-- Guard public.ensure_assured_profile() so an admin identity never creates a shadow row in public.users.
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
  if exists (select 1 from public.admins where auth_user_id = account.id::text) then
    raise exception using errcode = '42501', message = 'Administrator accounts must sign in through the dedicated Admin Console';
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

-- Update active admin store moderation RPC to write actor_admin_id.
create or replace function public.moderate_store_listing(store_id text, new_moderation text, decision_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result public.store_listings;
  admin_actor bigint := public.current_admin_id();
begin
  if admin_actor is null then
    raise exception using errcode = '42501', message = 'Administrator access required';
  end if;
  if new_moderation is null or new_moderation not in ('visible', 'hidden')
     or decision_reason is null or length(trim(decision_reason)) not between 10 and 500 then
    raise exception using errcode = '22023', message = 'Choose a moderation decision and explain the reason';
  end if;
  update public.store_listings
  set moderation = new_moderation, updated_at = now()
  where id = store_id
  returning * into result;
  if result.id is null then
    raise exception using errcode = 'P0002', message = 'Store not found';
  end if;
  insert into public.store_moderation(store_id, actor_admin_id, moderation, reason)
  values(result.id, admin_actor, new_moderation, trim(decision_reason));
  insert into public.activity_logs(owner_id, actor_admin_id, action, resource)
  values(result.owner_id, admin_actor, 'store_moderated', 'store:' || result.id || ':' || new_moderation);
  return to_jsonb(result);
end $$;

create or replace function public.superadmin_grant_serial(operator_user_id integer, device_serial text, device_name text)
returns public.devices language plpgsql security definer set search_path = '' as $$
declare
  result public.devices;
  admin_actor bigint := public.current_admin_id();
  clean_serial text;
  clean_name text;
begin
  if admin_actor is null then
    raise exception 'Superadmin access required';
  end if;
  if not exists (
    select 1 from public.users
    where id = operator_user_id and role = 'operator' and is_active
  ) then
    raise exception 'Target user must be an active operator';
  end if;
  clean_serial := upper(trim(device_serial));
  clean_name := trim(device_name);
  if length(clean_serial) < 1 or length(clean_serial) > 64 then
    raise exception 'Invalid serial number length';
  end if;
  if length(clean_name) < 1 or length(clean_name) > 120 then
    clean_name := 'Chamber Controller ' || clean_serial;
  end if;
  insert into public.devices (owner_id, serial_number, name, status, granted_by_admin_id, granted_at)
  values (operator_user_id, clean_serial, clean_name, 'online', admin_actor, now())
  on conflict (serial_number) do update set
    owner_id = excluded.owner_id,
    name = excluded.name,
    granted_by = null,
    granted_by_admin_id = excluded.granted_by_admin_id,
    granted_at = excluded.granted_at,
    status = 'online'
  returning * into result;
  insert into public.activity_logs(owner_id, actor_admin_id, action, resource)
  values (operator_user_id, admin_actor, 'grant_serial_id', 'devices:' || clean_serial || '->user:' || operator_user_id);
  return result;
end $$;

create or replace function public.superadmin_revoke_serial(target_device_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  dev public.devices;
  admin_actor bigint := public.current_admin_id();
begin
  if admin_actor is null then
    raise exception 'Superadmin access required';
  end if;
  select * into dev from public.devices where id = target_device_id;
  if dev.id is null then
    raise exception 'Device not found';
  end if;
  delete from public.devices where id = target_device_id;
  insert into public.activity_logs(owner_id, actor_admin_id, action, resource)
  values (dev.owner_id, admin_actor, 'revoke_serial_id', 'devices:' || dev.serial_number);
end $$;

notify pgrst, 'reload schema';
