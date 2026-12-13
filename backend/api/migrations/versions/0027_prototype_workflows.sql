create table public.workflow_records (
  id varchar(36) primary key,
  kind varchar(20) not null check (kind in ('batch','quality','application','name','ticket','report','maintenance','profile','account','alert')),
  record_key varchar(100),
  owner_id integer not null references public.users(id) on delete restrict,
  batch_id integer references public.batches(id) on delete restrict,
  assignee_id integer references public.users(id) on delete restrict,
  status varchar(24) not null,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workflow_record_key_unique unique(kind, record_key)
);
create index workflow_owner_kind on public.workflow_records(owner_id,kind,created_at desc);
create index workflow_batch_kind on public.workflow_records(batch_id,kind);
create index workflow_status_kind on public.workflow_records(kind,status,created_at);
create unique index workflow_single_current_profile on public.workflow_records(kind,status) where kind='profile' and status in ('approved','draft');
create unique index batches_one_active_per_tray on public.batches(tray_id) where tray_id is not null and status='active';
alter table public.workflow_records enable row level security;
revoke all on public.workflow_records from anon,authenticated;
comment on table public.workflow_records is 'Private server-validated workflows. No direct browser access. Server scopes every read and mutation.';

-- The only public moderation context is a boolean warning. Reports, reasons,
-- actor identities and private owner fields remain unavailable to anonymous SQL.
create or replace view public.published_store_projection with(security_barrier=true) as
select l.id,l.store_name,l.city,l.pickup,l.hours,l.price_per_kg,l.min_order_kg,
  l.availability,l.next_harvest_at,l.contact_phone,l.contact_email,l.description,
  l.photo_key,l.updated_at,r.rating_average,r.rating_count,
  exists(select 1 from public.workflow_records w where w.kind='report' and w.owner_id=l.owner_id
    and w.status='resolved' and w.payload->>'action'='Warning issued to operator'
    and coalesce(w.payload->>'reinstated','false')<>'true') as under_review
from public.store_listings l join public.users u on u.id=l.owner_id
cross join lateral (
  select round(avg(e.rating)::numeric,1) rating_average,count(e.id) rating_count
  from public.evaluations e join public.batches b on b.id=e.batch_id
  join public.users reviewer on reviewer.id=e.evaluator_id
  where b.owner_id=l.owner_id and reviewer.role='evaluator' and reviewer.is_active
    and e.evaluator_id<>b.owner_id
) r
where l.published and l.moderation='visible' and u.is_active and u.role='operator';
revoke all on public.published_store_projection from public,anon,authenticated;
notify pgrst,'reload schema';
