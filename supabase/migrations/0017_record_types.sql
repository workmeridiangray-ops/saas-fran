-- Company-defined record types with their own fields and a simple status workflow.

create table public.record_types (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z][a-z0-9-]{1,30}$'),
  singular text not null check (length(trim(singular)) between 2 and 40),
  plural text not null check (length(trim(plural)) between 2 and 40),
  statuses text[] not null check (cardinality(statuses) between 2 and 12),
  flow text not null default 'sequential' check (flow in ('free','sequential')),
  archived boolean not null default false, created_at timestamptz not null default now(),
  unique (id, company_id), unique (company_id, slug)
);
select app.secure('record_types', 'studio');
create policy record_types_members on public.record_types for select using (app.is_member(company_id));
grant select, insert, update on public.record_types to authenticated;
create trigger audit_record_types after insert or update or delete on public.record_types for each row execute function app.audit();
-- Statuses can be added at the end, never renamed or removed, so existing records stay valid.
create or replace function app.record_type_guard() returns trigger language plpgsql as $$
begin
  if new.slug <> old.slug then raise exception 'the address of a record type can''t change'; end if;
  if new.statuses[1:cardinality(old.statuses)] is distinct from old.statuses then raise exception 'statuses can only be added at the end'; end if;
  if (select count(distinct s) from unnest(new.statuses) s) <> cardinality(new.statuses) then raise exception 'each status must be different'; end if;
  return new;
end $$;
create trigger record_type_guard before update on public.record_types for each row execute function app.record_type_guard();

-- Fields can now belong to a record type.
alter table public.custom_fields drop constraint custom_fields_entity_check;
alter table public.custom_fields add constraint custom_fields_entity_check check (entity in ('branches','tasks','tickets','records'));
alter table public.custom_fields add column record_type_id uuid;
alter table public.custom_fields add foreign key (record_type_id, company_id) references public.record_types(id, company_id);
alter table public.custom_fields add check ((entity = 'records') = (record_type_id is not null));
alter table public.custom_fields drop constraint custom_fields_company_id_entity_key_key;
create unique index custom_fields_unique on public.custom_fields (company_id, entity, coalesce(record_type_id, '00000000-0000-0000-0000-000000000000'), key);
create or replace function app.custom_field_guard() returns trigger language plpgsql as $$
begin
  if new.key <> old.key or new.kind <> old.kind or new.entity <> old.entity or new.record_type_id is distinct from old.record_type_id then raise exception 'a field''s key, type and record type can''t change; archive it and add a new one'; end if;
  if new.kind = 'select' and exists (select 1 from unnest(old.options) o where o <> all(new.options)) then raise exception 'options can be added but not removed; archive the field instead'; end if;
  return new;
end $$;

create table public.records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  record_type_id uuid not null, number text not null, title text not null check (length(trim(title)) between 2 and 200),
  status text not null, branch_id uuid, custom jsonb not null default '{}' check (jsonb_typeof(custom) = 'object' and pg_column_size(custom) < 8000),
  created_by uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, company_id), unique (company_id, number),
  foreign key (record_type_id, company_id) references public.record_types(id, company_id),
  foreign key (branch_id, company_id) references public.branches(id, company_id)
);
create index records_type on public.records (company_id, record_type_id, created_at desc);
select app.secure('records', 'records', 'branch_id', 'created_by');
grant select, insert, update on public.records to authenticated;
create trigger audit_records after insert or update or delete on public.records for each row execute function app.audit();

create or replace function app.guard_record() returns trigger language plpgsql security definer set search_path = public as $$
declare t record_types%rowtype; o int; n int;
begin
  select * into t from record_types where id = new.record_type_id and company_id = new.company_id;
  if tg_op = 'INSERT' then
    if t.archived then raise exception 'this record type is archived'; end if;
    new.status := t.statuses[1];
    return new;
  end if;
  if new.record_type_id <> old.record_type_id or new.number <> old.number or new.created_by <> old.created_by then raise exception 'that can''t be changed'; end if;
  new.updated_at := now();
  if new.status <> old.status then
    o := array_position(t.statuses, old.status); n := array_position(t.statuses, new.status);
    if n is null then raise exception 'unknown status'; end if;
    if t.flow = 'sequential' and abs(n - o) <> 1 then raise exception 'from % a record can only move to the next or previous status', old.status; end if;
  end if;
  return new;
end $$;
create trigger guard_record before insert or update on public.records for each row execute function app.guard_record();

-- Validation looks up the right definitions for built-in records and for each record type.
create or replace function app.check_custom() returns trigger language plpgsql security definer set search_path = public as $$
declare k text; v jsonb; f custom_fields%rowtype; rt uuid := (to_jsonb(new) ->> 'record_type_id')::uuid;
begin
  if tg_op = 'UPDATE' and new.custom = old.custom then return new; end if;
  for k, v in select * from jsonb_each(new.custom) loop
    select * into f from custom_fields where company_id = new.company_id and entity = tg_table_name and record_type_id is not distinct from rt and key = k and not archived;
    if not found then raise exception 'unknown field "%"', k; end if;
    if f.kind = 'number' and (jsonb_typeof(v) <> 'number') then raise exception '% must be a number', f.label; end if;
    if f.kind = 'checkbox' and (jsonb_typeof(v) <> 'boolean') then raise exception '% must be yes or no', f.label; end if;
    if f.kind in ('text','date','select') and jsonb_typeof(v) <> 'string' then raise exception '% must be text', f.label; end if;
    if f.kind = 'date' and (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '% must be a date', f.label; end if;
    if f.kind = 'select' and not ((v #>> '{}') = any (f.options)) then raise exception '% has an option that isn''t allowed', f.label; end if;
    if f.kind = 'text' and length(v #>> '{}') > 500 then raise exception '% is too long', f.label; end if;
  end loop;
  for f in select * from custom_fields where company_id = new.company_id and entity = tg_table_name and record_type_id is not distinct from rt and required and not archived loop
    if not (new.custom ? f.key) or (new.custom -> f.key) = '""'::jsonb then raise exception '% is required', f.label; end if;
  end loop;
  return new;
end $$;
create trigger check_custom before insert or update on public.records for each row execute function app.check_custom();
