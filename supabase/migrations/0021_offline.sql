-- Inspections filled in without a connection. The device's key makes a repeated sync harmless.
alter table public.inspections add column client_key uuid unique, add column performed_at timestamptz, add column offline boolean not null default false;
alter table public.inspections add check (performed_at is null or completed_at is null or performed_at <= completed_at + interval '10 minutes');
alter table public.attachments add column client_key uuid unique;
