create table public.mobile_idempotency_keys (
    key varchar(64) primary key,
    digest varchar(64) not null,
    result jsonb,
    created_at timestamptz not null
);
create index ix_mobile_receipt_created on public.mobile_idempotency_keys(created_at);
alter table public.mobile_idempotency_keys enable row level security;
revoke all on public.mobile_idempotency_keys from public, anon, authenticated;
alter table public.notification_preferences add column if not exists email_summaries_enabled boolean not null default false;
