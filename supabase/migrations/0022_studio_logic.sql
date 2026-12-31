-- Studio: sections, order, fields that only show when another has a value, links between records,
-- statuses that need approval, and automatic actions when a record changes status.

alter table public.custom_fields drop constraint custom_fields_kind_check;
alter table public.custom_fields add constraint custom_fields_kind_check check (kind in ('text','number','date','select','checkbox','link'));
alter table public.custom_fields
  add column section text not null default '' check (length(section) <= 60),
  add column show_if_key text, add column show_if_value text check (length(show_if_value) <= 200),
  add column link_type_id uuid,
  add check ((show_if_key is null) = (show_if_value is null)), add check ((kind = 'link') = (link_type_id is not null)),
  add foreign key (link_type_id, company_id) references public.record_types(id, company_id);

create or replace function app.custom_field_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare c custom_fields;
begin
  if tg_op = 'UPDATE' then
    if new.key <> old.key or new.kind <> old.kind or new.entity <> old.entity or new.record_type_id is distinct from old.record_type_id or new.link_type_id is distinct from old.link_type_id then raise exception 'a field''s key, type and record type can''t change; archive it and add a new one'; end if;
    if new.kind = 'select' and exists (select 1 from unnest(old.options) o where o <> all(new.options)) then raise exception 'options can be added but not removed; archive the field instead'; end if;
    if new.archived and not old.archived and exists (select 1 from custom_fields f where f.company_id = new.company_id and f.entity = new.entity and f.record_type_id is not distinct from new.record_type_id and f.show_if_key = new.key and not f.archived) then
      raise exception 'other fields only show depending on this one; change or archive them first'; end if;
  end if;
  if new.show_if_key is not null then
    select * into c from custom_fields f where f.company_id = new.company_id and f.entity = new.entity and f.record_type_id is not distinct from new.record_type_id and f.key = new.show_if_key and not f.archived;
    if c.id is null or c.id = new.id or c.kind not in ('select','checkbox') then raise exception 'a field can only depend on a list or yes/no field in the same place'; end if;
    -- One level only, in both directions, so conditions can never form a loop.
    if c.show_if_key is not null or exists (select 1 from custom_fields f where f.company_id = new.company_id and f.entity = new.entity and f.record_type_id is not distinct from new.record_type_id and f.show_if_key = new.key and not f.archived) then
      raise exception 'a field that others depend on can''t itself depend on another'; end if;
    if c.kind = 'select' and not new.show_if_value = any (c.options) or c.kind = 'checkbox' and new.show_if_value not in ('true','false') then raise exception 'choose one of the values % can have', c.label; end if;
  end if;
  return new;
end $$;
drop trigger custom_field_guard on public.custom_fields;
create trigger custom_field_guard before insert or update on public.custom_fields for each row execute function app.custom_field_guard();

create or replace function app.field_visible(f custom_fields, p_custom jsonb) returns boolean language sql immutable as $$
  select f.show_if_key is null or coalesce(p_custom ->> f.show_if_key, 'false') = f.show_if_value
$$;
create or replace function app.check_custom() returns trigger language plpgsql security definer set search_path = public as $$
declare k text; v jsonb; f custom_fields%rowtype; rt uuid := (to_jsonb(new) ->> 'record_type_id')::uuid;
begin
  if tg_op = 'UPDATE' then
    if new.custom = old.custom then return new; end if;
    -- Values of archived fields aren't on any form, so an edit must carry them over rather than lose them.
    select new.custom || coalesce(jsonb_object_agg(e.key, e.value), '{}') into new.custom from jsonb_each(old.custom) e
      join custom_fields a on a.company_id = new.company_id and a.entity = tg_table_name and a.record_type_id is not distinct from rt and a.key = e.key and a.archived;
  end if;
  for k, v in select * from jsonb_each(new.custom) loop
    select * into f from custom_fields where company_id = new.company_id and entity = tg_table_name and record_type_id is not distinct from rt and key = k and (not archived or (tg_op = 'UPDATE' and old.custom -> k = v));
    if not found then raise exception 'unknown field "%"', k; end if;
    if f.archived then continue; end if;
    if not app.field_visible(f, new.custom) then raise exception '% doesn''t apply here', f.label; end if;
    if f.kind = 'number' and (jsonb_typeof(v) <> 'number') then raise exception '% must be a number', f.label; end if;
    if f.kind = 'checkbox' and (jsonb_typeof(v) <> 'boolean') then raise exception '% must be yes or no', f.label; end if;
    if f.kind in ('text','date','select','link') and jsonb_typeof(v) <> 'string' then raise exception '% must be text', f.label; end if;
    if f.kind = 'date' and (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '% must be a date', f.label; end if;
    if f.kind = 'select' and not ((v #>> '{}') = any (f.options)) then raise exception '% has an option that isn''t allowed', f.label; end if;
    if f.kind = 'text' and length(v #>> '{}') > 500 then raise exception '% is too long', f.label; end if;
    if f.kind = 'link' and not exists (select 1 from records r where r.company_id = new.company_id and r.record_type_id = f.link_type_id and r.id::text = v #>> '{}') then raise exception '% points to something that doesn''t exist', f.label; end if;
  end loop;
  for f in select * from custom_fields where company_id = new.company_id and entity = tg_table_name and record_type_id is not distinct from rt and required and not archived loop
    if app.field_visible(f, new.custom) and (not (new.custom ? f.key) or (new.custom -> f.key) = '""'::jsonb) then raise exception '% is required', f.label; end if;
  end loop;
  return new;
end $$;

alter table public.record_types add column approve_statuses text[] not null default '{}', add check (approve_statuses <@ statuses);

create table public.automations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade, record_type_id uuid not null,
  on_status text not null, action text not null check (action in ('notify_role','notify_creator','create_task','set_field')),
  role_id uuid, message text not null default '' check (length(message) <= 200), assignee_id uuid, due_days int check (due_days between 0 and 365),
  field_key text, field_value jsonb, active boolean not null default true, created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (record_type_id, company_id) references public.record_types(id, company_id), foreign key (role_id, company_id) references public.roles(id, company_id),
  foreign key (company_id, assignee_id) references public.memberships(company_id, user_id),
  check (action <> 'notify_role' or role_id is not null), check (action <> 'create_task' or length(trim(message)) >= 2), check (action <> 'set_field' or (field_key is not null and field_value is not null))
);
select app.secure('automations', 'studio');
grant select, insert, update, delete on public.automations to authenticated;
create policy automations_del on public.automations for delete using (app.has_perm(company_id, 'studio', 'configure'));
create trigger audit_automations after insert or update or delete on public.automations for each row execute function app.audit();
create table public.automation_runs (
  id bigint generated always as identity primary key, company_id uuid not null references public.companies(id) on delete cascade,
  automation_id uuid references public.automations(id) on delete set null, record_id uuid not null, action text not null, ok boolean not null, detail text, task_id uuid, at timestamptz not null default now(),
  foreign key (record_id, company_id) references public.records(id, company_id) on delete cascade
);
create index automation_runs_record on public.automation_runs(record_id, automation_id);
alter table public.automation_runs enable row level security;
create policy automation_runs_sel on public.automation_runs for select using (app.has_perm(company_id, 'studio', 'view') or exists (select 1 from records r where r.id = record_id));
grant select on public.automation_runs to authenticated;

create or replace function app.guard_automation() returns trigger language plpgsql security definer set search_path = public as $$
declare t record_types; f custom_fields;
begin
  select * into t from record_types where id = new.record_type_id and company_id = new.company_id;
  if not new.on_status = any (t.statuses) then raise exception 'unknown status'; end if;
  if new.action = 'set_field' then
    select * into f from custom_fields where company_id = new.company_id and record_type_id = new.record_type_id and key = new.field_key and not archived;
    if f.id is null or f.kind in ('link') then raise exception 'choose one of this record type''s fields'; end if;
    if f.kind = 'select' and not (new.field_value #>> '{}') = any (f.options) or f.kind = 'number' and jsonb_typeof(new.field_value) <> 'number' or f.kind = 'checkbox' and jsonb_typeof(new.field_value) <> 'boolean'
       or f.kind = 'date' and (new.field_value #>> '{}') not in ('today') then raise exception 'that value doesn''t fit %', f.label; end if;
  end if;
  return new;
end $$;
create trigger guard_automation before insert or update on public.automations for each row execute function app.guard_automation();

-- Setting a field happens as part of the status change itself. Actions never change a status, so they can't set each other off.
create or replace function app.guard_record() returns trigger language plpgsql security definer set search_path = public as $$
declare t record_types%rowtype; o int; n int; a record;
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
    if new.status = any (t.approve_statuses) and auth.uid() is not null and not app.has_perm(new.company_id, 'records', 'approve', null, null, new.branch_id, null, new.created_by) then
      raise exception 'moving to % needs someone who can approve records', new.status; end if;
    for a in select x.field_key, x.field_value, f as fld from automations x join custom_fields f on f.company_id = x.company_id and f.record_type_id = x.record_type_id and f.key = x.field_key and not f.archived
              where x.record_type_id = new.record_type_id and x.on_status = new.status and x.action = 'set_field' and x.active order by x.created_at loop
      if app.field_visible(a.fld, new.custom) then new.custom := new.custom || jsonb_build_object(a.field_key, case when (a.fld).kind = 'date' then to_jsonb(to_char(now(), 'YYYY-MM-DD')) else a.field_value end); end if;
    end loop;
  end if;
  return new;
end $$;

create or replace function app.run_automations() returns trigger language plpgsql security definer set search_path = public as $$
declare a automations; t record_types; msg text; link text; k int; tid uuid;
begin
  if new.status = old.status then return null; end if;
  select * into t from record_types where id = new.record_type_id; link := '/records/' || t.slug || '/' || new.id;
  for a in select * from automations where record_type_id = new.record_type_id and on_status = new.status and active order by created_at loop
    msg := left(replace(replace(a.message, '{title}', new.title), '{number}', new.number), 200);
    -- A failed action is written down and never blocks the person changing the status.
    begin
      if a.action = 'notify_role' then
        insert into notifications(company_id, user_id, title, body, href) select new.company_id, m.user_id, coalesce(nullif(msg, ''), t.singular || ' ' || new.number || ' is now ' || new.status), new.title, link
          from memberships m join membership_roles mr on mr.membership_id = m.id where m.company_id = new.company_id and m.status = 'active' and mr.role_id = a.role_id and m.user_id is distinct from auth.uid()
           and (cardinality(m.branch_ids) = 0 or new.branch_id = any (m.branch_ids));
        get diagnostics k = row_count; insert into automation_runs(company_id, automation_id, record_id, action, ok, detail) values (new.company_id, a.id, new.id, a.action, true, k || ' people told');
      elsif a.action = 'notify_creator' then
        insert into notifications(company_id, user_id, title, body, href) select new.company_id, m.user_id, coalesce(nullif(msg, ''), t.singular || ' ' || new.number || ' is now ' || new.status), new.title, link from memberships m where m.company_id = new.company_id and m.user_id = new.created_by and m.status = 'active';
        insert into automation_runs(company_id, automation_id, record_id, action, ok) values (new.company_id, a.id, new.id, a.action, true);
      elsif a.action = 'create_task' then
        -- Moving back and forth doesn't pile up duplicates: one open task per rule and record.
        if exists (select 1 from automation_runs r join tasks x on x.id = r.task_id where r.record_id = new.id and r.automation_id = a.id and x.status in ('open','in_progress','blocked')) then continue; end if;
        insert into tasks(company_id, branch_id, title, description, assignee_id, created_by, due_at)
          values (new.company_id, new.branch_id, msg, t.singular || ' ' || new.number || ': ' || new.title, (select m.user_id from memberships m where m.company_id = new.company_id and m.user_id = a.assignee_id and m.status = 'active'), coalesce(auth.uid(), new.created_by), case when a.due_days is not null then now() + make_interval(days => a.due_days) end) returning id into tid;
        if a.assignee_id is not null and a.assignee_id is distinct from auth.uid() then insert into notifications(company_id, user_id, title, body, href) values (new.company_id, a.assignee_id, 'New task: ' || msg, new.title, '/tasks/' || tid); end if;
        insert into automation_runs(company_id, automation_id, record_id, action, ok, task_id) values (new.company_id, a.id, new.id, a.action, true, tid);
      else
        insert into automation_runs(company_id, automation_id, record_id, action, ok) values (new.company_id, a.id, new.id, a.action, true);
      end if;
    exception when others then insert into automation_runs(company_id, automation_id, record_id, action, ok, detail) values (new.company_id, a.id, new.id, a.action, false, left(sqlerrm, 300)); end;
  end loop;
  return null;
end $$;
create trigger run_automations after update of status on public.records for each row execute function app.run_automations();
