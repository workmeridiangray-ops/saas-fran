-- Several approval steps in a row before one of the company's own records may reach a status. The requests use the same
-- inbox, limits, cover and history as purchases; this only adds where they come from and what happens once they're approved.

create table record_approvals (
  company_id uuid not null references companies(id) on delete cascade, record_type_id uuid not null, status text not null,
  amount_key text,                                                      -- a number field: approval limits and "only from" apply to it
  steps jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 5),   -- [{role_id, label, from?}]
  created_at timestamptz not null default now(), primary key (record_type_id, status),
  foreign key (record_type_id, company_id) references record_types(id, company_id)
);
select app.secure('record_approvals', 'studio');
create policy record_approvals_members on record_approvals for select using (app.is_member(company_id));
create policy record_approvals_del on record_approvals for delete using (app.has_perm(company_id, 'studio', 'configure'));
grant select, insert, update, delete on record_approvals to authenticated;
create trigger audit_record_approvals after insert or update or delete on record_approvals for each row execute function app.audit();

create function app.guard_record_approval() returns trigger language plpgsql security definer set search_path = public as $$
declare t record_types; s jsonb; n int := 0; r roles; out jsonb := '[]'; begin
  select * into t from record_types where id = new.record_type_id and company_id = new.company_id;
  if not coalesce(new.status = any (t.statuses[2:]), false) then raise exception 'choose a status a record can move to'; end if;
  if new.amount_key is not null and not exists (select 1 from custom_fields where company_id = new.company_id and record_type_id = new.record_type_id and key = new.amount_key and kind = 'number' and not archived) then raise exception 'the amount must be one of this record type''s number fields'; end if;
  for s in select * from jsonb_array_elements(new.steps) loop
    select * into r from roles where id = (s ->> 'role_id')::uuid and company_id = new.company_id; if r.id is null then raise exception 'choose a role for each step'; end if;
    if s ->> 'from' is not null and (new.amount_key is null or n = 0 or (s ->> 'from')::numeric <= 0) then raise exception 'only later steps can depend on the amount, and only when there is an amount field'; end if;
    out := out || jsonb_strip_nulls(jsonb_build_object('role_id', r.id, 'label', r.name, 'from', (s ->> 'from')::numeric)); n := n + 1; end loop;
  new.steps := out; return new; end $$;
create trigger guard_record_approval before insert or update on record_approvals for each row execute function app.guard_record_approval();
create function app.keep_amount_field() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if new.archived and not old.archived and exists (select 1 from record_approvals where record_type_id = new.record_type_id and amount_key = new.key) then raise exception 'approval steps use this field as their amount; change those first'; end if; return new; end $$;
create trigger keep_amount_field before update on custom_fields for each row execute function app.keep_amount_field();

alter table approval_requests add column to_status text, add column moved_at timestamptz, add check ((kind = 'record') = (to_status is not null));
create unique index approval_requests_one_record on approval_requests(subject_id) where kind = 'record' and status = 'pending';

-- Everything about a record's request is worked out here, so nobody can ask with their own steps or a smaller amount.
create function app.record_request() returns trigger language plpgsql security definer set search_path = public as $$
declare r records; t record_types; a record_approvals; amt numeric; o int; n int; begin
  if tg_op = 'UPDATE' then
    if new.to_status is distinct from old.to_status or (new.moved_at is distinct from old.moved_at and pg_trigger_depth() < 2) then raise exception 'a submitted approval request cannot be altered'; end if; return new; end if;
  new.moved_at := null; if new.kind <> 'record' then return new; end if;
  select * into r from records where id = new.subject_id and company_id = new.company_id for update;
  if r.id is null or not app.has_perm(r.company_id, 'records', 'edit', null, null, r.branch_id, null, r.created_by) then raise exception 'you can''t change that record' using errcode = '42501'; end if;
  select * into t from record_types where id = r.record_type_id; select * into a from record_approvals where record_type_id = r.record_type_id and status = new.to_status;
  if a.status is null then raise exception 'moving to % doesn''t need these approval steps', new.to_status; end if;
  if exists (select 1 from approval_requests where kind = 'record' and subject_id = r.id and status = 'pending') then raise exception 'this record is already waiting for approval'; end if;
  o := array_position(t.statuses, r.status); n := array_position(t.statuses, new.to_status);
  if n = o then raise exception 'it is already %', r.status; end if;
  if t.flow = 'sequential' and abs(n - o) <> 1 then raise exception 'from % a record can only move to the next or previous status', r.status; end if;
  if a.amount_key is not null then
    amt := (r.custom ->> a.amount_key)::numeric;
    if amt is null then raise exception 'fill in % first: the approval steps depend on it', (select label from custom_fields where record_type_id = r.record_type_id and key = a.amount_key); end if;
    if amt < 0 then raise exception 'the amount can''t be below zero'; end if; end if;
  new.branch_id := r.branch_id; new.department_id := null; new.title := left(r.number || ' ' || r.title || ': ' || new.to_status, 200); new.amount_minor := round(coalesce(amt, 0) * 100);
  select jsonb_agg(jsonb_build_object('role_id', s ->> 'role_id', 'label', s ->> 'label') order by i) into new.steps from jsonb_array_elements(a.steps) with ordinality x(s, i) where s ->> 'from' is null or amt >= (s ->> 'from')::numeric;
  return new; end $$;
create trigger ab_record before insert or update on approval_requests for each row execute function app.record_request();

-- Once every step has said yes, the record moves by itself, with its automatic actions.
create function app.record_request_done() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if tg_op = 'INSERT' then perform public.notify_role(new.company_id, (new.steps -> 0 ->> 'role_id')::uuid, 'Approval needed: ' || new.title, '', '/approvals?open=' || new.id, new.branch_id, null);
  elsif new.status = 'approved' and old.status = 'pending' then
    update records set status = new.to_status where id = new.subject_id and company_id = new.company_id; update approval_requests set moved_at = now() where id = new.id; end if;
  return null; end $$;
create trigger record_request_done after insert or update of status on approval_requests for each row when (new.kind = 'record') execute function app.record_request_done();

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
  -- What is being approved stays as it was when it was sent.
  if exists (select 1 from approval_requests where kind = 'record' and subject_id = old.id and status = 'pending') then raise exception 'this record is waiting for approval; withdraw the request to change it'; end if;
  new.updated_at := now();
  if new.status <> old.status then
    o := array_position(t.statuses, old.status); n := array_position(t.statuses, new.status);
    if n is null then raise exception 'unknown status'; end if;
    if t.flow = 'sequential' and abs(n - o) <> 1 then raise exception 'from % a record can only move to the next or previous status', old.status; end if;
    if auth.uid() is not null then
      if exists (select 1 from record_approvals where record_type_id = new.record_type_id and status = new.status) then
        if not exists (select 1 from approval_requests where kind = 'record' and subject_id = old.id and to_status = new.status and status = 'approved' and moved_at is null) then raise exception 'moving to % needs its approval steps first', new.status; end if;
      elsif new.status = any (t.approve_statuses) and not app.has_perm(new.company_id, 'records', 'approve', null, null, new.branch_id, null, new.created_by) then
        raise exception 'moving to % needs someone who can approve records', new.status; end if; end if;
    for a in select x.field_key, x.field_value, f as fld from automations x join custom_fields f on f.company_id = x.company_id and f.record_type_id = x.record_type_id and f.key = x.field_key and not f.archived
              where x.record_type_id = new.record_type_id and x.on_status = new.status and x.action = 'set_field' and x.active order by x.created_at loop
      if app.field_visible(a.fld, new.custom) then new.custom := new.custom || jsonb_build_object(a.field_key, case when (a.fld).kind = 'date' then to_jsonb(to_char(now(), 'YYYY-MM-DD')) else a.field_value end); end if;
    end loop;
  end if;
  return new;
end $$;

-- Whoever decides sees what they're deciding on, even when their role doesn't open records.
create function public.approval_record(p_request uuid) returns table(slug text, record_type_id uuid, number text, title text, status text, custom jsonb) language sql stable security definer set search_path = public as $$
  select t.slug, t.id, r.number, r.title, r.status, r.custom from approval_requests q join records r on r.id = q.subject_id and r.company_id = q.company_id join record_types t on t.id = r.record_type_id
   where q.id = p_request and q.kind = 'record' and (app.has_perm(q.company_id, 'approvals', 'view', null, null, q.branch_id, q.department_id) or (q.requester_id = auth.uid() and app.is_member(q.company_id)) or app.covers_today(q.company_id, q.branch_id, q.department_id) or app.support_can_read(q.company_id)) $$;
revoke all on function public.approval_record(uuid) from public; grant execute on function public.approval_record(uuid) to authenticated;

-- The people who decide the next step are told when it's their turn. Before, only the requester heard.
create or replace function app.apply_decision() returns trigger language plpgsql security definer set search_path = public as $$
declare r approval_requests; final text;
begin
  select * into r from approval_requests where id = new.request_id;
  if new.outcome = 'rejected' then final := 'rejected';
  elsif r.current_step + 1 >= jsonb_array_length(r.steps) then final := 'approved';
  end if;
  if final is null then
    update approval_requests set current_step = current_step + 1 where id = r.id;
    if nullif(r.steps -> (r.current_step + 1) ->> 'role_id', '') is not null then
      perform public.notify_role(r.company_id, (r.steps -> (r.current_step + 1) ->> 'role_id')::uuid, 'Approval needed: ' || r.title, '', '/approvals?open=' || r.id, r.branch_id, r.department_id); end if;
  else
    update approval_requests set status = final where id = r.id;
    if r.kind = 'purchase' then update requisitions set status = final where id = r.subject_id and company_id = r.company_id; end if;
  end if;
  insert into notifications(company_id, user_id, title, body, href)
  values (r.company_id, r.requester_id,
          case when final = 'approved' then 'Approved: ' when final = 'rejected' then 'Rejected: ' else 'Step approved: ' end || r.title,
          coalesce(new.reason, ''), '/approvals?open=' || r.id);
  return new;
end $$;

-- The status a record is waiting for, for anyone who can open the record (they may not see approvals themselves).
create function app.record_waiting(p_record uuid) returns text language sql stable security definer set search_path = public as $$
  select q.to_status from approval_requests q join records r on r.id = q.subject_id and r.company_id = q.company_id where q.kind = 'record' and q.status = 'pending' and r.id = p_record and app.has_perm(r.company_id, 'records', 'view', null, null, r.branch_id, null, r.created_by) $$;
revoke all on function app.record_waiting(uuid) from public; grant execute on function app.record_waiting(uuid) to authenticated;
