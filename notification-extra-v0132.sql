-- After notification-detail-v0131.sql; preserve rows and RLS.
begin;
alter table public.ispi_notification_jobs drop constraint if exists ispi_notification_jobs_source_type_check;
alter table public.ispi_notification_jobs add constraint ispi_notification_jobs_source_type_check check (source_type in ('todo','schedule','overdue','daily','system'));
alter table public.ispi_notification_delivery_history drop constraint if exists ispi_notification_delivery_history_source_type_check;
alter table public.ispi_notification_delivery_history add constraint ispi_notification_delivery_history_source_type_check check (source_type in ('todo','schedule','overdue','daily','system'));
commit;
