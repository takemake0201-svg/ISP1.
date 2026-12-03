-- Apply once after existing notification-jobs-schema.sql. Existing rows preserved.
begin;
alter table public.ispi_notification_jobs add column if not exists target_at timestamptz;
alter table public.ispi_notification_jobs add column if not exists detail jsonb not null default '{}'::jsonb;
alter table public.ispi_notification_jobs drop constraint if exists ispi_notification_detail_size;
alter table public.ispi_notification_jobs add constraint ispi_notification_detail_size check (jsonb_typeof(detail)='object' and octet_length(detail::text)<=4096);
commit;

-- Append-only delivery result history. Only owner may read; browser cannot write.
begin;
create table if not exists public.ispi_notification_delivery_history (
 id bigint generated always as identity primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 job_id bigint not null,
 source_type text not null check (source_type in ('todo','schedule')),
 source_id text not null,
 device_id bigint not null,
 notify_at timestamptz not null,
 status text not null check (status in ('accepted','failed','expired_subscription')),
 attempts integer not null check (attempts between 1 and 4),
 http_status integer,
 created_at timestamptz not null default now()
);
create index if not exists ispi_delivery_user_recent on public.ispi_notification_delivery_history(user_id,created_at desc);
create index if not exists ispi_delivery_created on public.ispi_notification_delivery_history(created_at);
alter table public.ispi_notification_delivery_history enable row level security;
revoke all on public.ispi_notification_delivery_history from public,anon,authenticated;
grant select on public.ispi_notification_delivery_history to authenticated;
grant select,insert,delete on public.ispi_notification_delivery_history to service_role;
grant usage,select on sequence public.ispi_notification_delivery_history_id_seq to service_role;
drop policy if exists delivery_history_owner_read on public.ispi_notification_delivery_history;
create policy delivery_history_owner_read on public.ispi_notification_delivery_history for select to authenticated using ((select auth.uid())=user_id);
commit;
