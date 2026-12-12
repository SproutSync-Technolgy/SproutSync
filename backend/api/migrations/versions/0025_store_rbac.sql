set local lock_timeout = '5s';

-- Staff roles are not a hierarchy: administrators oversee rather than operate.
create or replace function public.is_operator() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.users
    where id=public.current_profile_id() and role='operator' and is_active)
$$;

create or replace function public.can_view_owner(target integer) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.users u
    where u.id=public.current_profile_id() and u.is_active and (
      u.role in ('admin','superadmin')
      or (u.role='operator' and u.id=target)
      or (u.role='evaluator' and exists(
        select 1 from public.evaluator_access a where a.owner_id=target
        and (a.evaluator_id=u.id or (a.evaluator_id is null and lower(a.evaluator_email)=lower(u.email)))
      ))
    ))
$$;

-- Direct PostgREST writes and the inline RPC must enforce the same QA role.
drop policy if exists evaluator_submit on public.evaluations;
create policy evaluator_submit on public.evaluations for insert to authenticated
with check (
  evaluator_id=public.current_profile_id()
  and exists(select 1 from public.users u where u.id=public.current_profile_id() and u.role='evaluator' and u.is_active)
  and exists(select 1 from public.batches b where b.id=batch_id and b.owner_id<>public.current_profile_id() and public.can_view_owner(b.owner_id))
);
drop policy if exists evaluator_update on public.evaluations;
create policy evaluator_update on public.evaluations for update to authenticated
using (
  evaluator_id=public.current_profile_id()
  and exists(select 1 from public.users u where u.id=public.current_profile_id() and u.role='evaluator' and u.is_active)
)
with check (
  evaluator_id=public.current_profile_id()
  and exists(select 1 from public.users u where u.id=public.current_profile_id() and u.role='evaluator' and u.is_active)
  and exists(select 1 from public.batches b where b.id=batch_id and b.owner_id<>public.current_profile_id() and public.can_view_owner(b.owner_id))
);

create or replace function public.rate_batch_inline(target_batch_id integer, star_rating integer, optional_comments text default '')
returns public.evaluations language plpgsql security definer set search_path='' as $$
declare actor integer:=public.current_profile_id(); batch_owner integer; result public.evaluations;
begin
  if not exists(select 1 from public.users where id=actor and role='evaluator' and is_active) then
    raise exception using errcode='42501',message='Evaluator access required';
  end if;
  if star_rating is null or star_rating not between 1 and 5 or length(coalesce(optional_comments,''))>4000 then
    raise exception using errcode='22023',message='Invalid assessment';
  end if;
  select owner_id into batch_owner from public.batches where id=target_batch_id;
  if batch_owner is null or batch_owner=actor or not public.can_view_owner(batch_owner) then
    raise exception using errcode='42501',message='Batch is not shared with this evaluator';
  end if;
  insert into public.evaluations(evaluator_id,batch_id,rating,comments,created_at)
  values(actor,target_batch_id,star_rating,coalesce(optional_comments,''),now())
  on conflict(evaluator_id,batch_id) do update set rating=excluded.rating,
    comments=case when excluded.comments<>'' then excluded.comments else public.evaluations.comments end,
    created_at=now()
  returning * into result;
  insert into public.activity_logs(owner_id,actor_id,action,resource)
    values(batch_owner,actor,'rate_batch','batches:'||target_batch_id||':stars:'||star_rating);
  return result;
end $$;
revoke all on function public.rate_batch_inline(integer,integer,text) from public,anon;
grant execute on function public.rate_batch_inline(integer,integer,text) to authenticated;

create table public.store_listings (
  id varchar(36) primary key default gen_random_uuid()::text,
  owner_id integer not null unique references public.users(id) on delete restrict,
  store_name varchar(120) not null check(length(trim(store_name)) between 2 and 120),
  city varchar(120) not null check(length(trim(city)) between 2 and 120),
  pickup varchar(240) not null check(length(trim(pickup)) between 2 and 240),
  hours varchar(120) not null default '',
  price_per_kg double precision not null constraint store_price_check check(price_per_kg>0 and price_per_kg<=1000000),
  min_order_kg double precision not null constraint store_minimum_check check(min_order_kg>0 and min_order_kg<=10000),
  availability varchar(16) not null default 'sold_out' constraint store_availability_check check(availability in ('available','limited','sold_out')),
  next_harvest_at timestamptz,
  contact_phone varchar(40) not null default '',
  contact_email varchar(320) not null default '',
  description varchar(2000) not null default '',
  photo_key varchar(16) not null default 'harvest' constraint store_photo_check check(photo_key in ('harvest','growing','early','packed','market')),
  published boolean not null default false,
  moderation varchar(16) not null default 'visible' constraint store_moderation_check check(moderation in ('visible','hidden')),
  updated_at timestamptz not null default now(),
  constraint store_contact_check check(not published or length(trim(contact_phone))>0 or length(trim(contact_email))>0),
  constraint store_phone_check check(contact_phone='' or contact_phone ~ '^\+?[0-9][0-9 ()-]{5,38}[0-9]$'),
  constraint store_email_check check(contact_email='' or contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
);
create index store_public_name on public.store_listings(store_name,id) where published and moderation='visible';
create table public.store_moderation (
  id integer generated by default as identity primary key,
  store_id varchar(36) not null references public.store_listings(id) on delete restrict,
  actor_id integer not null references public.users(id) on delete restrict,
  moderation varchar(16) not null check(moderation in ('visible','hidden')),
  reason varchar(500) not null check(length(trim(reason)) between 10 and 500),
  created_at timestamptz not null default now()
);
create index store_moderation_store_id on public.store_moderation(store_id);
alter table public.store_listings enable row level security;
alter table public.store_moderation enable row level security;
revoke all on public.store_listings,public.store_moderation from public,anon,authenticated;
grant select on public.store_listings,public.store_moderation to authenticated;
create policy store_staff_read on public.store_listings for select to authenticated
using(public.is_superadmin() or (owner_id=public.current_profile_id() and public.is_operator()));
create policy store_moderation_read on public.store_moderation for select to authenticated using(public.is_superadmin());

-- Explicit allowlist projection: no private users.*, ownership, moderation or audit.
create function public.public_store_directory(page_limit integer default 60,page_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if page_limit is null or page_limit not between 1 and 100 or page_offset is null or page_offset<0 then
    raise exception using errcode='22023',message='Invalid directory page';
  end if;
  select coalesce(jsonb_agg(row_data order by store_name,id),'[]'::jsonb) into result from (
    select l.store_name,l.id,jsonb_build_object(
      'id',l.id,'store_name',l.store_name,'city',l.city,'pickup',l.pickup,'hours',l.hours,
      'price_per_kg',l.price_per_kg,'min_order_kg',l.min_order_kg,'availability',l.availability,
      'next_harvest_at',l.next_harvest_at,'contact_phone',l.contact_phone,'contact_email',l.contact_email,
      'description',l.description,'photo_key',l.photo_key,'updated_at',l.updated_at,
      'rating_average',r.avg,'rating_count',r.count
    ) row_data
    from public.store_listings l join public.users u on u.id=l.owner_id
    cross join lateral (
      select round(avg(e.rating)::numeric,1) avg,count(e.id) count
      from public.evaluations e join public.batches b on b.id=e.batch_id
      join public.users reviewer on reviewer.id=e.evaluator_id
      where b.owner_id=l.owner_id and reviewer.role='evaluator' and reviewer.is_active and e.evaluator_id<>b.owner_id
    ) r
    where l.published and l.moderation='visible' and u.is_active and u.role='operator'
    order by l.store_name,l.id limit page_limit offset page_offset
  ) projected;
  return result;
end $$;
revoke all on function public.public_store_directory(integer,integer) from public;
grant execute on function public.public_store_directory(integer,integer) to anon,authenticated;

create function public.own_store_listing() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_operator() then raise exception using errcode='42501',message='Operator access required'; end if;
  return (select to_jsonb(l) from public.store_listings l where owner_id=public.current_profile_id());
end $$;

create function public.save_store_listing(listing jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result public.store_listings; actor integer:=public.current_profile_id();
begin
  if not public.is_operator() then raise exception using errcode='42501',message='Operator access required'; end if;
  if listing is null or jsonb_typeof(listing)<>'object' or exists(
    select 1 from jsonb_object_keys(listing) k where k not in (
      'store_name','city','pickup','hours','price_per_kg','min_order_kg','availability','next_harvest_at',
      'contact_phone','contact_email','description','photo_key','published'
    )
  ) then raise exception using errcode='22023',message='Invalid store fields'; end if;
  if not listing ?& array['store_name','city','pickup','price_per_kg','min_order_kg','availability']
    or exists(select 1 from jsonb_each(listing) e where e.key<>'next_harvest_at' and e.value='null'::jsonb)
    or (listing ? 'published' and jsonb_typeof(listing->'published')<>'boolean')
    or jsonb_typeof(listing->'price_per_kg')<>'number' or jsonb_typeof(listing->'min_order_kg')<>'number'
    or exists(select 1 from jsonb_each(listing) e where e.key in ('store_name','city','pickup','hours','availability','contact_phone','contact_email','description','photo_key') and jsonb_typeof(e.value)<>'string')
  then raise exception using errcode='22023',message='Invalid store values'; end if;
  if nullif(listing->>'next_harvest_at','') is not null and listing->>'next_harvest_at' !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then
    raise exception using errcode='22023',message='Harvest date must include a timezone';
  end if;
  insert into public.store_listings(owner_id,store_name,city,pickup,hours,price_per_kg,min_order_kg,
    availability,next_harvest_at,contact_phone,contact_email,description,photo_key,published)
  values(actor,trim(listing->>'store_name'),trim(listing->>'city'),trim(listing->>'pickup'),trim(coalesce(listing->>'hours','')),
    (listing->>'price_per_kg')::double precision,(listing->>'min_order_kg')::double precision,
    listing->>'availability',nullif(listing->>'next_harvest_at','')::timestamptz,
    trim(coalesce(listing->>'contact_phone','')),lower(trim(coalesce(listing->>'contact_email',''))),
    trim(coalesce(listing->>'description','')),coalesce(listing->>'photo_key','harvest'),coalesce((listing->>'published')::boolean,false))
  on conflict(owner_id) do update set store_name=excluded.store_name,city=excluded.city,pickup=excluded.pickup,
    hours=excluded.hours,price_per_kg=excluded.price_per_kg,min_order_kg=excluded.min_order_kg,
    availability=excluded.availability,next_harvest_at=excluded.next_harvest_at,contact_phone=excluded.contact_phone,
    contact_email=excluded.contact_email,description=excluded.description,photo_key=excluded.photo_key,
    published=excluded.published,updated_at=now()
  returning * into result;
  -- moderation is intentionally retained on grower edits.
  insert into public.activity_logs(owner_id,actor_id,action,resource) values(actor,actor,'store_saved','store:'||result.id);
  return to_jsonb(result);
end $$;

create function public.admin_store_listings(page_limit integer default 100,page_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_superadmin() then raise exception using errcode='42501',message='Administrator access required'; end if;
  if page_limit is null or page_limit not between 1 and 100 or page_offset is null or page_offset<0 then
    raise exception using errcode='22023',message='Invalid store page'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(rows) order by rows.updated_at desc,rows.id),'[]'::jsonb)
    from (select * from public.store_listings order by updated_at desc,id limit page_limit offset page_offset) rows);
end $$;

create function public.moderate_store_listing(store_id text,new_moderation text,decision_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result public.store_listings; actor integer:=public.current_profile_id();
begin
  if not public.is_superadmin() then raise exception using errcode='42501',message='Administrator access required'; end if;
  if new_moderation is null or new_moderation not in ('visible','hidden') or decision_reason is null or length(trim(decision_reason)) not between 10 and 500 then
    raise exception using errcode='22023',message='Choose a moderation decision and explain the reason'; end if;
  update public.store_listings set moderation=new_moderation,updated_at=now() where id=store_id returning * into result;
  if result.id is null then raise exception using errcode='P0002',message='Store not found'; end if;
  insert into public.store_moderation(store_id,actor_id,moderation,reason) values(result.id,actor,new_moderation,trim(decision_reason));
  insert into public.activity_logs(owner_id,actor_id,action,resource) values(result.owner_id,actor,'store_moderated','store:'||result.id||':'||new_moderation);
  return to_jsonb(result);
end $$;

revoke all on function public.own_store_listing(),public.save_store_listing(jsonb),public.admin_store_listings(integer,integer),public.moderate_store_listing(text,text,text) from public,anon;
grant execute on function public.own_store_listing(),public.save_store_listing(jsonb),public.admin_store_listings(integer,integer),public.moderate_store_listing(text,text,text) to authenticated;
notify pgrst,'reload schema';
