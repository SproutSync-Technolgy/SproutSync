-- Existing identities and assessments are preserved. Only the API may change
-- lifecycle or quality records, including the handoff to another reviewer.
create table public.workspace_notices (
  id varchar(36) primary key,
  recipient_id integer not null references public.users(id) on delete cascade,
  kind varchar(20) not null,
  title varchar(120) not null,
  body varchar(300) not null,
  page varchar(40) not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index workspace_inbox on public.workspace_notices(recipient_id,created_at desc,id desc);
create table public.alert_receipts (
  recipient_id integer not null references public.users(id) on delete cascade,
  alert_id integer not null references public.alerts(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key(recipient_id,alert_id)
);
create table public.report_attempts (
  id varchar(36) primary key,
  sender varchar(64) not null,
  created_at timestamptz not null default now()
);
create index report_window on public.report_attempts(created_at,sender);
alter table public.workspace_notices enable row level security;
alter table public.alert_receipts enable row level security;
alter table public.report_attempts enable row level security;
revoke all on public.workspace_notices,public.alert_receipts,public.report_attempts from public,anon,authenticated;
create unique index workflow_open_quality on public.workflow_records(batch_id)
  where kind='quality' and status in ('pending','in_progress');
create index workflow_history on public.workflow_records(created_at desc,id desc);
revoke insert,update,delete on public.evaluator_access,public.evaluations,public.batches,public.alerts from public,anon,authenticated;
revoke execute on function public.rate_batch_inline(integer,integer,text),
  public.operator_approve_request(integer),public.initialize_workspace() from public,anon,authenticated;

-- Legacy security-definer entry points must not bypass the reviewed role flow.
do $migration$
declare entry regprocedure;
begin
  for entry in select p.oid::regprocedure from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in
      ('operator_update_evaluator','superadmin_assign_evaluator','superadmin_update_account','seed_demo_data')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated',entry);
  end loop;
end $migration$;

create or replace function public.grant_evaluator_access(target_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor integer:=public.current_profile_id(); target public.users; result public.evaluator_access;
begin
  if actor is null or not public.is_operator() then
    raise exception using errcode='42501',message='Grower access required';
  end if;
  select * into target from public.users where lower(email)=lower(trim(target_email))
    and is_active and role='evaluator' and id<>actor for update;
  if target.id is null then
    raise exception using errcode='22023',message='Choose an active, approved evaluator';
  end if;
  insert into public.evaluator_access(owner_id,evaluator_email,evaluator_id,granted_by,granted_at)
    values(actor,lower(target.email),target.id,actor,now())
    on conflict(owner_id,evaluator_email) do update
    set evaluator_id=excluded.evaluator_id,granted_by=actor,granted_at=now()
    returning * into result;
  return jsonb_build_object('access',to_jsonb(result));
end $$;
revoke execute on function public.grant_evaluator_access(text) from public,anon;
grant execute on function public.grant_evaluator_access(text) to authenticated;

-- Match FastAPI. New identities wait for approval. An email match never
-- transfers an existing subject, even when the new email is verified.
CREATE OR REPLACE FUNCTION public.ensure_profile() RETURNS public.users
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
    DECLARE account auth.users; result public.users; provider text; given_name text; family_name text; full_name_value text;
    BEGIN
      SELECT * INTO account FROM auth.users WHERE id = auth.uid();
      IF account.id IS NULL OR account.email_confirmed_at IS NULL THEN RAISE EXCEPTION 'Verify your email before continuing'; END IF;
      PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(lower(account.email),0));
      provider := CASE WHEN (account.raw_app_meta_data->'providers') ? 'google' THEN 'google' ELSE 'email' END;
      SELECT * INTO result FROM public.users WHERE google_subject = account.id::text;
      IF result.id IS NULL THEN
        SELECT * INTO result FROM public.users WHERE lower(email)=lower(account.email);
        IF result.id IS NOT NULL THEN
          RAISE EXCEPTION USING errcode='42501', message='This email already belongs to another authentication identity. Contact support.';
        ELSE
          INSERT INTO public.users(google_subject,email,display_name,role,is_active)
          VALUES(account.id::text,lower(account.email),'','pending',true) RETURNING * INTO result;
        END IF;
      END IF;
      IF NOT result.is_active THEN RAISE EXCEPTION 'Your account is inactive'; END IF;
      IF NOT result.profile_complete AND provider='google' THEN
        full_name_value := COALESCE(nullif(account.raw_user_meta_data->>'full_name',''),nullif(account.raw_user_meta_data->>'name',''),'');
        given_name := COALESCE(nullif(account.raw_user_meta_data->>'given_name',''),nullif(account.raw_user_meta_data->>'first_name',''),split_part(full_name_value,' ',1));
        family_name := COALESCE(nullif(account.raw_user_meta_data->>'family_name',''),nullif(account.raw_user_meta_data->>'last_name',''),nullif(trim(substr(full_name_value,length(given_name)+1)),''),'');
        UPDATE public.users SET registration_provider='google',
          first_name=CASE WHEN first_name='' THEN left(given_name,80) ELSE first_name END,
          last_name=CASE WHEN last_name='' THEN left(family_name,80) ELSE last_name END,
          display_name=CASE WHEN display_name='' THEN left(full_name_value,200) ELSE display_name END,
          avatar_url=COALESCE(avatar_url,account.raw_user_meta_data->>'avatar_url',account.raw_user_meta_data->>'picture'),
          onboarding_email_verified_at=COALESCE(onboarding_email_verified_at, NOW())
        WHERE id=result.id RETURNING * INTO result;
      END IF;
      IF provider='google' OR provider='email' OR EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(auth.jwt()->'amr','[]'::jsonb)) method WHERE method->>'method'='otp') THEN
        UPDATE public.users SET onboarding_email_verified_at=COALESCE(onboarding_email_verified_at, NOW()) WHERE id=result.id RETURNING * INTO result;
      END IF;
      RETURN result;
    END $$;
notify pgrst,'reload schema';
