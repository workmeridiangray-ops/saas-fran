-- Work that belongs to a department, approval rules for some branches or departments, ticket categories that choose who deals with them,
-- stock on its way between branches, following up an inspection, training given by role, and billing contacts.

-- ---------- 1. Departments ----------
alter table tasks add column department_id uuid, add foreign key (department_id, company_id) references departments(id, company_id);
alter table task_schedules add column department_id uuid, add foreign key (department_id, company_id) references departments(id, company_id);
alter table tickets add column department_id uuid, add foreign key (department_id, company_id) references departments(id, company_id);
alter table requisitions add column department_id uuid, add foreign key (department_id, company_id) references departments(id, company_id);
alter table purchase_orders add column department_id uuid, add foreign key (department_id, company_id) references departments(id, company_id);
alter table approval_requests add column department_id uuid, add foreign key (department_id, company_id) references departments(id, company_id);
alter table staff_profiles add column department_id uuid, add foreign key (department_id, company_id) references departments(id, company_id);
alter table invitations add column department_ids uuid[] not null default '{}';
create index tasks_department on tasks(department_id) where department_id is not null; create index tickets_department on tickets(department_id) where department_id is not null;
-- Everyone who works there may read the names; only people who manage the organisation may change them.
alter policy departments_select on departments using (app.has_perm(company_id, 'organisation', 'view') or app.support_can_read(company_id)
  or exists (select 1 from memberships m where m.company_id = departments.company_id and m.user_id = auth.uid() and m.status = 'active' and m.external_kind is null));

-- A limit to departments covers the work that has one: tasks, tickets, purchasing and approvals. Anything else is decided by role and place, as before.
create or replace function app.has_perm(p_company uuid, p_res text, p_act text, p_brand uuid default null, p_region uuid default null, p_branch uuid default null, p_dept uuid default null, p_owner uuid default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_brand uuid := p_brand; v_region uuid := p_region; v_chain uuid[];
begin
  if p_branch is not null and (v_brand is null or v_region is null) then
    select coalesce(v_brand, b.brand_id), coalesce(v_region, b.region_id) into v_brand, v_region from branches b where b.id = p_branch;
  end if;
  v_chain := case when v_region is null then '{}' else app.region_chain(v_region) end;
  return exists (
    select 1
    from memberships m
    join membership_roles mr on mr.membership_id = m.id and mr.company_id = m.company_id
    join roles r on r.id = mr.role_id and r.company_id = m.company_id
    cross join lateral jsonb_array_elements(r.grants) g
    join companies c on c.id = m.company_id
    where m.company_id = p_company and m.user_id = auth.uid() and m.status = 'active'
      and c.status <> 'closed'
      and (c.status <> 'suspended' or p_res = 'billing' or p_act = 'view')
      and (cardinality(m.brand_ids) = 0 or coalesce(v_brand = any (m.brand_ids), false))
      and (cardinality(m.region_ids) = 0 or m.region_ids && v_chain)
      and (cardinality(m.branch_ids) = 0 or coalesce(p_branch = any (m.branch_ids), false))
      and (cardinality(m.department_ids) = 0 or p_res not in ('tasks', 'tickets', 'purchasing', 'approvals') or coalesce(p_dept = any (m.department_ids), false))
      and (g->>'resource' in ('*', p_res))
      and (g->'actions' = '"*"'::jsonb or g->'actions' ? p_act)
      and (coalesce((g->>'ownOnly')::boolean, false) = false or p_owner = auth.uid())
  );
end $$;
-- Work you raised or were given stays yours to see, whichever department it is for.
create function app.dept_or_mine(p_company uuid, p_dept uuid, p_one uuid, p_two uuid) returns uuid language sql stable security definer set search_path = public as $$
  select case when auth.uid() in (p_one, p_two) then coalesce((select m.department_ids[1] from memberships m where m.company_id = p_company and m.user_id = auth.uid() and m.status = 'active'), p_dept) else p_dept end $$;
create function app.in_department(p_company uuid, p_user uuid, p_dept uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.company_id = p_company and m.user_id = p_user and m.status = 'active' and (cardinality(m.department_ids) = 0 or coalesce(p_dept = any (m.department_ids), false))) $$;
revoke all on function app.dept_or_mine(uuid, uuid, uuid, uuid), app.in_department(uuid, uuid, uuid) from public; grant execute on function app.dept_or_mine(uuid, uuid, uuid, uuid), app.in_department(uuid, uuid, uuid) to authenticated;

alter policy tasks_sel on tasks using (app.has_perm(company_id, 'tasks', 'view', null, null, branch_id, app.dept_or_mine(company_id, department_id, assignee_id, created_by), assignee_id) or app.support_can_read(company_id));
alter policy tasks_ins on tasks with check (app.has_perm(company_id, 'tasks', 'create', null, null, branch_id, app.dept_or_mine(company_id, department_id, assignee_id, created_by), assignee_id));
alter policy tasks_upd on tasks using (app.has_perm(company_id, 'tasks', 'edit', null, null, branch_id, app.dept_or_mine(company_id, department_id, assignee_id, created_by), assignee_id))
  with check (app.has_perm(company_id, 'tasks', 'edit', null, null, branch_id, app.dept_or_mine(company_id, department_id, assignee_id, created_by), assignee_id));
alter policy task_schedules_sel on task_schedules using (app.has_perm(company_id, 'tasks', 'view', null, null, branch_id, department_id) or app.support_can_read(company_id));
alter policy task_schedules_ins on task_schedules with check (app.has_perm(company_id, 'tasks', 'create', null, null, branch_id, department_id));
alter policy task_schedules_upd on task_schedules using (app.has_perm(company_id, 'tasks', 'edit', null, null, branch_id, department_id)) with check (app.has_perm(company_id, 'tasks', 'edit', null, null, branch_id, department_id));
alter policy tickets_sel on tickets using (app.has_perm(company_id, 'tickets', 'view', null, null, branch_id, app.dept_or_mine(company_id, department_id, assignee_id, created_by)) or app.support_can_read(company_id));
alter policy tickets_ins on tickets with check (app.has_perm(company_id, 'tickets', 'create', null, null, branch_id, app.dept_or_mine(company_id, department_id, assignee_id, created_by)));
alter policy tickets_upd on tickets using (app.has_perm(company_id, 'tickets', 'edit', null, null, branch_id, app.dept_or_mine(company_id, department_id, assignee_id, created_by)))
  with check (app.has_perm(company_id, 'tickets', 'edit', null, null, branch_id, app.dept_or_mine(company_id, department_id, assignee_id, created_by)));
alter policy requisitions_sel on requisitions using (app.has_perm(company_id, 'purchasing', 'view', null, null, branch_id, app.dept_or_mine(company_id, department_id, requester_id, null)) or app.support_can_read(company_id));
alter policy requisitions_ins on requisitions with check (app.has_perm(company_id, 'purchasing', 'create', null, null, branch_id, department_id));
alter policy requisitions_upd on requisitions using (app.has_perm(company_id, 'purchasing', 'edit', null, null, branch_id, app.dept_or_mine(company_id, department_id, requester_id, null)))
  with check (app.has_perm(company_id, 'purchasing', 'edit', null, null, branch_id, app.dept_or_mine(company_id, department_id, requester_id, null)));
alter policy purchase_orders_sel on purchase_orders using (app.has_perm(company_id, 'purchasing', 'view', null, null, branch_id, department_id) or app.support_can_read(company_id));
alter policy purchase_orders_ins on purchase_orders with check (app.has_perm(company_id, 'purchasing', 'create', null, null, branch_id, department_id));
alter policy purchase_orders_upd on purchase_orders using (app.has_perm(company_id, 'purchasing', 'edit', null, null, branch_id, department_id)) with check (app.has_perm(company_id, 'purchasing', 'edit', null, null, branch_id, department_id));

-- Someone who works for one department orders for that department without having to say so.
create function app.default_department() returns trigger language plpgsql security definer set search_path = public as $$ declare mine uuid[]; begin
  if new.department_id is null then select department_ids into mine from memberships where company_id = new.company_id and user_id = auth.uid() and status = 'active'; if cardinality(mine) = 1 then new.department_id := mine[1]; end if; end if; return new; end $$;
create trigger aa_department before insert on requisitions for each row execute function app.default_department();
create trigger aa_department before insert on task_schedules for each row execute function app.default_department();
-- An order and an approval carry the department of the request they are for; nobody types it, and it never moves while a decision is pending.
create function app.request_department() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if tg_op = 'UPDATE' then if (new.branch_id, new.department_id) is distinct from (old.branch_id, old.department_id) then raise exception 'a submitted approval request cannot be altered'; end if; return new; end if;
  if tg_table_name = 'purchase_orders' then select department_id into new.department_id from requisitions where id = (to_jsonb(new) ->> 'requisition_id')::uuid and company_id = new.company_id;
  elsif to_jsonb(new) ->> 'kind' = 'purchase' then select department_id into new.department_id from requisitions where id = (to_jsonb(new) ->> 'subject_id')::uuid and company_id = new.company_id; end if; return new; end $$;
create trigger aa_department before insert on purchase_orders for each row execute function app.request_department();
create trigger aa_department before insert or update on approval_requests for each row execute function app.request_department();
create function app.task_department() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if new.department_id is null and new.schedule_id is not null then select department_id into new.department_id from task_schedules where id = new.schedule_id; end if; return new; end $$;
create trigger aa_department before insert on tasks for each row execute function app.task_department();

-- ---------- 2. Approval rules for some branches or departments; approvers only for their own ----------
alter table approval_rules add column branch_ids uuid[] not null default '{}', add column department_ids uuid[] not null default '{}';
create function app.covers_today(p_company uuid, p_branch uuid, p_dept uuid) returns boolean language sql stable security definer set search_path = public, app as $$
  select exists (select 1 from approval_cover c where c.company_id = p_company and c.to_user = auth.uid() and c.ended_at is null and app.is_member(p_company)
    and app.today(p_company) between c.from_date and c.to_date and app.can_approve(p_company, c.from_user) and app.member_covers(p_company, c.from_user, p_branch) and app.in_department(p_company, c.from_user, p_dept)) $$;
revoke all on function app.covers_today(uuid, uuid, uuid) from public; grant execute on function app.covers_today(uuid, uuid, uuid) to authenticated;
alter policy approval_requests_sel on approval_requests using (app.has_perm(company_id, 'approvals', 'view', null, null, branch_id, department_id) or (requester_id = auth.uid() and app.is_member(company_id)) or app.covers_today(company_id, branch_id, department_id) or app.support_can_read(company_id));
alter policy approval_decisions_ins on approval_decisions with check (decided_by = auth.uid() and app.can_anywhere(company_id, 'approvals', 'approve') and exists (select 1 from approval_requests r where r.id = approval_decisions.request_id and r.company_id = approval_decisions.company_id
  and (app.has_perm(r.company_id, 'approvals', 'approve', null, null, r.branch_id, r.department_id) or app.covers_today(r.company_id, r.branch_id, r.department_id))));
drop function public.notify_role(uuid, uuid, text, text, text, uuid);
create function public.notify_role(p_company uuid, p_role uuid, p_title text, p_body text, p_href text, p_branch uuid default null, p_dept uuid default null) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not app.is_member(p_company) then raise exception 'not a member of this company' using errcode = '42501'; end if;
  if p_href is not null and left(p_href, 1) <> '/' then raise exception 'links must stay inside the app'; end if;
  insert into notifications(company_id, user_id, title, body, href)
  select p_company, m.user_id, left(p_title, 200), left(coalesce(p_body, ''), 500), p_href from memberships m join membership_roles mr on mr.membership_id = m.id
   where m.company_id = p_company and m.status = 'active' and mr.role_id = p_role and m.user_id <> auth.uid() and app.member_covers(p_company, m.user_id, p_branch) and app.in_department(p_company, m.user_id, p_dept);
  get diagnostics n = row_count; if n > 0 then return n; end if;
  insert into notifications(company_id, user_id, title, body, href)
  select distinct p_company, m.user_id, left(p_title, 200), left(coalesce(p_body, ''), 500), p_href from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id
   where m.company_id = p_company and m.status = 'active' and m.user_id <> auth.uid() and r.grants @> '[{"resource":"*","actions":"*"}]' and app.member_covers(p_company, m.user_id, null);
  get diagnostics n = row_count; return n;
end $$;
revoke all on function public.notify_role(uuid, uuid, text, text, text, uuid, uuid) from public; grant execute on function public.notify_role(uuid, uuid, text, text, text, uuid, uuid) to authenticated;
-- The same small change in functions that are otherwise as they were. It stops here if one of them no longer reads as expected.
do $$ declare x text[]; src text; begin
  foreach x slice 1 in array array[
    ['app.check_decision', 'own_step and app.member_covers(r.company_id, auth.uid(), r.branch_id)', 'own_step and app.member_covers(r.company_id, auth.uid(), r.branch_id) and app.in_department(r.company_id, auth.uid(), r.department_id)'],
    ['app.check_decision', 'app.member_covers(r.company_id, c.from_user, r.branch_id)', 'app.member_covers(r.company_id, c.from_user, r.branch_id) and app.in_department(r.company_id, c.from_user, r.department_id)'],
    ['public.declare_incident', 'null, null, k.branch_id)', 'null, null, k.branch_id, k.department_id)'], ['public.declare_incident', 'null, null, x)', 'null, null, x, k.department_id)'],
    ['public.update_incident', 'null, null, k.branch_id)', 'null, null, k.branch_id, k.department_id)'],
    ['public.return_goods', 'null, null, o.branch_id)', 'null, null, o.branch_id, o.department_id)'], ['public.decide_supplier_invoice', 'null, null, po.branch_id)', 'null, null, po.branch_id, po.department_id)']] loop
    src := pg_get_functiondef(x[1]::regproc); if position(x[2] in src) = 0 then raise exception '% no longer contains: %', x[1], x[2]; end if; execute replace(src, x[2], x[3]);
  end loop; end $$;

-- ---------- 3. Ticket categories: who deals with what ----------
create table ticket_categories (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade, name text not null check (length(trim(name)) between 2 and 60),
  department_id uuid, assignee_id uuid references profiles(id), active boolean not null default true, created_at timestamptz not null default now(), foreign key (department_id, company_id) references departments(id, company_id));
create unique index ticket_categories_name on ticket_categories(company_id, lower(name)) where active;
alter table ticket_categories enable row level security; grant select, insert, update on ticket_categories to authenticated;
create policy ticket_categories_sel on ticket_categories for select using (app.can_anywhere(company_id, 'tickets', 'view') or app.can_anywhere(company_id, 'tickets', 'create') or app.support_can_read(company_id));
create policy ticket_categories_ins on ticket_categories for insert with check (app.has_perm(company_id, 'tickets', 'configure'));
create policy ticket_categories_upd on ticket_categories for update using (app.has_perm(company_id, 'tickets', 'configure')) with check (app.has_perm(company_id, 'tickets', 'configure'));
create trigger audit_ticket_categories after insert or update or delete on ticket_categories for each row execute function app.audit();
create function app.check_category() returns trigger language plpgsql security definer set search_path = public as $$ begin
  new.name := trim(new.name); if new.assignee_id is not null and not exists (select 1 from memberships where company_id = new.company_id and user_id = new.assignee_id and status = 'active' and external_kind is null) then raise exception 'choose someone who works here'; end if; return new; end $$;
create trigger check_category before insert or update on ticket_categories for each row execute function app.check_category();
-- What the person raising it chose always wins. The category's person is used only if they can open tickets for that branch.
create function app.route_ticket() returns trigger language plpgsql security definer set search_path = public as $$ declare c ticket_categories; begin
  select * into c from ticket_categories where company_id = new.company_id and active and lower(name) = lower(trim(new.category)); if c.id is null then return new; end if;
  new.category := c.name; new.department_id := coalesce(new.department_id, c.department_id);
  if new.assignee_id is null and c.assignee_id is not null and app.member_covers(new.company_id, c.assignee_id, new.branch_id) then new.assignee_id := c.assignee_id; end if; return new; end $$;
create trigger aa_route before insert on tickets for each row execute function app.route_ticket();
-- The person given a ticket is told; with nobody named, the people who look after that department are.
create function app.tell_ticket_people() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if new.assignee_id is not null then
    if new.assignee_id is distinct from auth.uid() and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then insert into notifications(company_id, user_id, title, body, href) values (new.company_id, new.assignee_id, 'Ticket for you: ' || left(new.title, 180), new.number, '/tickets/' || new.id); end if;
  elsif new.department_id is not null and (tg_op = 'INSERT' or new.department_id is distinct from old.department_id) then
    insert into notifications(company_id, user_id, title, body, href) select distinct new.company_id, m.user_id, 'Ticket for your department: ' || left(new.title, 170), new.number, '/tickets/' || new.id
      from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id cross join lateral jsonb_array_elements(r.grants) g
     where m.company_id = new.company_id and m.status = 'active' and new.department_id = any (m.department_ids) and m.user_id is distinct from auth.uid() and app.member_covers(new.company_id, m.user_id, new.branch_id) and g->>'resource' in ('*', 'tickets') and (g->'actions' = '"*"'::jsonb or g->'actions' ? 'edit');
  end if; return null; end $$;
create trigger tell_people after insert or update of assignee_id, department_id on tickets for each row execute function app.tell_ticket_people();

-- ---------- 4. Stock on its way between branches ----------
create table stock_transfers (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade, from_branch uuid not null, to_branch uuid not null, item_id uuid not null, qty numeric(14,3) not null check (qty > 0), note text not null default '',
  status text not null default 'on_the_way' check (status in ('on_the_way','received','cancelled')), sent_by uuid, sent_at timestamptz not null default now(), received_qty numeric(14,3) check (received_qty between 0 and qty), closed_note text not null default '', closed_by uuid, closed_at timestamptz,
  check (from_branch <> to_branch), foreign key (from_branch, company_id) references branches(id, company_id), foreign key (to_branch, company_id) references branches(id, company_id), foreign key (item_id, company_id) references catalog_items(id, company_id));
create index stock_transfers_open on stock_transfers(company_id) where status = 'on_the_way';
alter table stock_transfers enable row level security; grant select on stock_transfers to authenticated;
create policy stock_transfers_sel on stock_transfers for select using (app.has_perm(company_id, 'inventory', 'view', null, null, from_branch) or app.has_perm(company_id, 'inventory', 'view', null, null, to_branch) or app.support_can_read(company_id));
create trigger audit_stock_transfers after insert or update or delete on stock_transfers for each row execute function app.audit();
-- Stock can't be moved by writing one half of a transfer by hand.
create function app.transfers_in_pairs() returns trigger language plpgsql set search_path = public as $$ begin if current_user = 'authenticated' and new.kind in ('transfer_in', 'transfer_out') then raise exception 'use a transfer, so what leaves one branch arrives at the other' using errcode = '42501'; end if; return new; end $$;
create trigger aa_transfers_in_pairs before insert on stock_movements for each row execute function app.transfers_in_pairs();
drop function public.transfer_stock(uuid, uuid, uuid, numeric, text);
create function public.transfer_stock(p_from uuid, p_to uuid, p_item uuid, p_qty numeric, p_note text default '') returns uuid language plpgsql security definer set search_path = public as $$
declare f branches; t branches; id_ uuid; it text;
begin
  select * into f from branches where id = p_from; select * into t from branches where id = p_to;
  if f.id is null or t.id is null or f.company_id <> t.company_id then raise exception 'choose two branches in this company'; end if;
  if p_from = p_to then raise exception 'choose a different destination branch'; end if;
  if not app.has_perm(f.company_id, 'inventory', 'create', null, null, p_from) then raise exception 'you cannot move stock out of this branch' using errcode = '42501'; end if;
  if t.status in ('closed','closing') then raise exception 'the destination branch is closing or closed'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'enter a quantity above zero'; end if;
  select name into it from catalog_items where id = p_item and company_id = f.company_id; if it is null then raise exception 'choose an item'; end if;
  insert into stock_movements(company_id, branch_id, item_id, qty, kind, ref, note) values (f.company_id, p_from, p_item, -p_qty, 'transfer_out', t.code, left(coalesce(p_note, ''), 500));
  insert into stock_transfers(company_id, from_branch, to_branch, item_id, qty, note, sent_by) values (f.company_id, p_from, p_to, p_item, p_qty, left(trim(coalesce(p_note, '')), 500), auth.uid()) returning id into id_;
  perform app.notify_covering(f.company_id, array[p_to], 'inventory', 'create', 'Stock on its way to ' || t.name, trim_scale(p_qty) || ' × ' || it || ' · ' || f.name, '/stock?tab=transfers'); return id_;
end $$;
create function public.receive_transfer(p_id uuid, p_qty numeric, p_note text default '') returns void language plpgsql security definer set search_path = public as $$
declare x stock_transfers; f branches; it text; begin
  select * into x from stock_transfers where id = p_id for update;
  if x.id is null or not app.has_perm(x.company_id, 'inventory', 'create', null, null, x.to_branch) then raise exception 'you cannot receive stock at this branch' using errcode = '42501'; end if;
  if x.status <> 'on_the_way' then raise exception 'this transfer is already closed'; end if;
  if p_qty is null or p_qty < 0 or p_qty > x.qty then raise exception 'enter what arrived: nothing up to the amount sent'; end if;
  if p_qty < x.qty and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'say what happened to the rest'; end if;
  select * into f from branches where id = x.from_branch; select name into it from catalog_items where id = x.item_id;
  if p_qty > 0 then insert into stock_movements(company_id, branch_id, item_id, qty, kind, ref, note) values (x.company_id, x.to_branch, x.item_id, p_qty, 'transfer_in', f.code, left(trim(coalesce(p_note, '')), 500)); end if;
  update stock_transfers set status = 'received', received_qty = p_qty, closed_note = left(trim(coalesce(p_note, '')), 500), closed_by = auth.uid(), closed_at = now() where id = p_id;
  if p_qty < x.qty then perform app.notify_covering(x.company_id, array[x.from_branch], 'inventory', 'create', 'A transfer arrived short', trim_scale(p_qty) || ' / ' || trim_scale(x.qty) || ' × ' || it || ' · ' || trim(p_note), '/stock?tab=transfers'); end if;
end $$;
create function public.cancel_transfer(p_id uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare x stock_transfers; t branches; begin
  select * into x from stock_transfers where id = p_id for update;
  if x.id is null or not app.has_perm(x.company_id, 'inventory', 'create', null, null, x.from_branch) then raise exception 'you cannot cancel this transfer' using errcode = '42501'; end if;
  if x.status <> 'on_the_way' then raise exception 'this transfer is already closed'; end if;
  if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'say why it was cancelled'; end if;
  select * into t from branches where id = x.to_branch;
  insert into stock_movements(company_id, branch_id, item_id, qty, kind, ref, note) values (x.company_id, x.from_branch, x.item_id, x.qty, 'transfer_in', t.code, left(trim(p_note), 500));
  update stock_transfers set status = 'cancelled', closed_note = left(trim(p_note), 500), closed_by = auth.uid(), closed_at = now() where id = p_id;
end $$;
-- Someone who sees only their own branch still needs to name the one they are sending to.
create function public.transfer_places(p_company uuid) returns table (id uuid, name text) language sql stable security definer set search_path = public as $$
  select b.id, b.name from branches b where b.company_id = p_company and b.status not in ('closed', 'closing') and app.can_anywhere(p_company, 'inventory', 'create') order by 2 $$;
-- The other end of a transfer, by name, for someone who sees only their own branch.
create function app.branch_name(p_company uuid, p_branch uuid) returns text language sql stable security definer set search_path = public as $$
  select b.name from branches b where b.id = p_branch and b.company_id = p_company and (app.can_anywhere(p_company, 'inventory', 'view') or app.support_can_read(p_company)) $$;
revoke all on function public.transfer_stock(uuid, uuid, uuid, numeric, text), public.receive_transfer(uuid, numeric, text), public.cancel_transfer(uuid, text), public.transfer_places(uuid) from public;
grant execute on function public.transfer_stock(uuid, uuid, uuid, numeric, text), public.receive_transfer(uuid, numeric, text), public.cancel_transfer(uuid, text), public.transfer_places(uuid) to authenticated;

-- ---------- 5. Going back after an inspection ----------
alter table inspections add column follows uuid, add foreign key (follows, company_id) references inspections(id, company_id);
create unique index inspections_one_follow_up on inspections(follows) where status = 'scheduled';
create function app.check_follow_up() returns trigger language plpgsql security definer set search_path = public as $$ declare o inspections; begin
  if tg_op = 'UPDATE' then if new.follows is distinct from old.follows then raise exception 'what an inspection follows up is set when it is planned'; end if; return new; end if;
  if new.follows is null then return new; end if; select * into o from inspections where id = new.follows and company_id = new.company_id;
  if o.id is null or o.status <> 'completed' or o.branch_id <> new.branch_id then raise exception 'only a finished inspection of the same branch can be followed up'; end if; return new; end $$;
create trigger check_follow_up before insert or update of follows on inspections for each row execute function app.check_follow_up();

-- ---------- 6. Training given by role ----------
alter table enrolments add column due_on date, add column reminded_at timestamptz;
create table course_rules (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade, course_id uuid, path_id uuid, role_ids uuid[] not null default '{}', due_days int not null default 14 check (due_days between 1 and 365), active boolean not null default true,
  created_by uuid default auth.uid() references profiles(id), created_at timestamptz not null default now(), check (num_nonnulls(course_id, path_id) = 1), foreign key (course_id, company_id) references courses(id, company_id), foreign key (path_id, company_id) references learning_paths(id, company_id));
create unique index course_rules_one on course_rules(company_id, coalesce(course_id, path_id)) where active;
alter table course_rules enable row level security; grant select, insert, update on course_rules to authenticated;
create policy course_rules_sel on course_rules for select using (app.can_anywhere(company_id, 'training', 'assign') or app.support_can_read(company_id));
create policy course_rules_ins on course_rules for insert with check (app.has_perm(company_id, 'training', 'assign'));
create policy course_rules_upd on course_rules for update using (app.has_perm(company_id, 'training', 'assign')) with check (app.has_perm(company_id, 'training', 'assign'));
create trigger audit_course_rules after insert or update or delete on course_rules for each row execute function app.audit();
-- Gives people the courses their role calls for. Safe to run again: a current pass or a course under way is left alone, and one that ran out is given again.
create function app.apply_course_rules(p_company uuid, p_user uuid default null) returns int language plpgsql security definer set search_path = public as $$
declare x record; n int := 0; begin
  for x in select r.id, r.course_id, r.path_id, r.due_days, m.user_id, c.title from course_rules r join memberships m on m.company_id = r.company_id and m.status = 'active' and m.external_kind is null and (p_user is null or m.user_id = p_user) left join courses c on c.id = r.course_id left join learning_paths p on p.id = r.path_id
    where r.company_id = p_company and r.active and coalesce(c.status, p.status) = 'active' and (cardinality(r.role_ids) = 0 or exists (select 1 from membership_roles mr where mr.membership_id = m.id and mr.role_id = any (r.role_ids))) loop
    if x.course_id is not null then
      insert into enrolments(company_id, course_id, user_id, due_on) values (p_company, x.course_id, x.user_id, app.today(p_company) + x.due_days)
      on conflict (course_id, user_id) do update set status = 'assigned', attempts = 0, score = null, completed_at = null, expires_at = null, due_on = excluded.due_on, reminded_at = null where enrolments.status = 'passed' and enrolments.expires_at < now();
      if found then insert into notifications(company_id, user_id, title, body, href) values (p_company, x.user_id, 'Training assigned', x.title, '/training/' || x.course_id); n := n + 1; end if;
    else
      insert into path_people(path_id, user_id, company_id) values (x.path_id, x.user_id, p_company) on conflict (path_id, user_id) do nothing;
      if found then perform app.next_on_path(x.path_id, x.user_id); n := n + 1; end if;
    end if;
  end loop; return n; end $$;
create function app.role_brings_training() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if tg_table_name = 'course_rules' then if new.active then perform app.apply_course_rules(new.company_id); end if; else perform app.apply_course_rules(new.company_id, (select user_id from memberships where id = new.membership_id)); end if; return null; end $$;
create trigger apply_course_rule after insert or update of active, role_ids on course_rules for each row execute function app.role_brings_training();
create trigger role_brings_training after insert on membership_roles for each row execute function app.role_brings_training();
create function app.run_training() returns int language plpgsql security definer set search_path = public as $$ declare co record; n int := 0; k int; begin
  for co in select id from companies where status not in ('closed', 'suspended') and exists (select 1 from course_rules r where r.company_id = companies.id and r.active) loop n := n + app.apply_course_rules(co.id); end loop;
  with due as (update enrolments e set reminded_at = now() from courses c, companies o where c.id = e.course_id and o.id = e.company_id and o.status not in ('closed', 'suspended') and c.status = 'active' and e.status <> 'passed' and e.reminded_at is null and e.due_on <= app.today(e.company_id) + 3 returning e.company_id, e.user_id, e.course_id, c.title)
  insert into notifications(company_id, user_id, title, body, href) select d.company_id, d.user_id, 'Training due soon', d.title, '/training/' || d.course_id from due d join memberships m on m.company_id = d.company_id and m.user_id = d.user_id and m.status = 'active';
  get diagnostics k = row_count; return n + k; end $$;
revoke all on function app.apply_course_rules(uuid, uuid), app.run_training() from public;

-- ---------- 7. Who gets the bills ----------
alter table platform_invoices add column mailed_at timestamptz, add column late_mailed_at timestamptz, add column receipt_mailed_at timestamptz;
update platform_invoices set mailed_at = now(), late_mailed_at = now(), receipt_mailed_at = now();
create function public.set_billing_contacts(p_company uuid, p_emails text[]) returns void language plpgsql security definer set search_path = public as $$ declare e text; begin
  if not app.has_perm(p_company, 'billing', 'configure') then raise exception 'only a billing owner can change who gets the invoices' using errcode = '42501'; end if;
  if cardinality(p_emails) > 5 then raise exception 'choose up to five addresses'; end if;
  foreach e in array p_emails loop if e !~ '^[^@\s,]+@[^@\s,]+\.[^@\s,]+$' or length(e) > 200 then raise exception 'check this address: %', e; end if; end loop;
  update subscriptions set billing_email = nullif(array_to_string(p_emails, ','), '') where company_id = p_company; end $$;
revoke all on function public.set_billing_contacts(uuid, text[]) from public; grant execute on function public.set_billing_contacts(uuid, text[]) to authenticated;
-- Invoices, late notices and receipts nobody has been emailed about yet. Taking one marks it, so it goes out once.
create function app.take_invoice_mail() returns table (kind text, number text, amount_minor bigint, currency text, due_at timestamptz, company text, recipients text[]) language plpgsql security definer set search_path = public as $$ begin
  return query with picked as (select i.id, case when i.status = 'paid' and i.receipt_mailed_at is null and i.amount_minor > 0 and i.paid_at > now() - interval '7 days' then 'receipt'
        when i.status = 'open' and i.mailed_at is null then 'invoice' when i.status = 'open' and i.due_at < now() and i.late_mailed_at is null then 'late' end k from platform_invoices i for update),
    marked as (update platform_invoices i set mailed_at = coalesce(i.mailed_at, now()), late_mailed_at = case when p.k = 'late' then now() else i.late_mailed_at end, receipt_mailed_at = case when p.k = 'receipt' then now() else i.receipt_mailed_at end from picked p where p.id = i.id and p.k is not null returning p.k, i.number n, i.amount_minor a, i.currency cur, i.due_at d, i.company_id cid)
  select m.k, m.n, m.a::bigint, m.cur::text, m.d, c.name, coalesce(string_to_array(s.billing_email, ','), (select array_agg(distinct p.email) from memberships x join membership_roles mr on mr.membership_id = x.id join roles r on r.id = mr.role_id join profiles p on p.id = x.user_id where x.company_id = m.cid and x.status = 'active' and r.grants @> '[{"resource":"*","actions":"*"}]'), '{}')
    from marked m join companies c on c.id = m.cid left join subscriptions s on s.company_id = m.cid; end $$;
revoke all on function app.take_invoice_mail() from public;

-- ---------- 8. Ready-made forms the industries were missing ----------
insert into starter_forms(kind, industry, name, items, name_es, items_es) values
 ('inspection','retail','Merchandising visit',E'This week''s promotion is on display where it should be | 4\nPrices on the shelf match the till | 5 | critical\nPlanned layout followed | 3\nNo empty shelves while there is stock at the back | 4\nOld promotion material taken down | 2\nProducts safe to sell: no recalled or out-of-date items | 5 | critical',
  'Visita de exposición',E'La promoción de la semana está expuesta donde toca | 4\nLos precios del estante coinciden con la caja | 5 | critical\nSe sigue la distribución prevista | 3\nNo hay estantes vacíos con género en el almacén | 4\nMaterial de promociones pasadas retirado | 2\nProductos aptos para la venta: nada retirado ni caducado | 5 | critical'),
 ('inspection','restaurants','Recipe and portion check',E'Current recipe card at the station | 4\nIngredients are the approved ones | 5 | critical\nPortions weighed and within the card | 4\nAllergens on the card match the dish served | 5 | critical\nPlating matches the photo | 2\nWaste written down | 2',
  'Control de recetas y raciones',E'Ficha de receta vigente en el puesto | 4\nLos ingredientes son los aprobados | 5 | critical\nRaciones pesadas y dentro de la ficha | 4\nLos alérgenos de la ficha coinciden con el plato servido | 5 | critical\nEl emplatado coincide con la foto | 2\nMerma anotada | 2'),
 ('inspection','printing','Print quality visit',E'Artwork approval kept with each job | 5 | critical\nColours match the proof | 4\nCut and fold within tolerance | 4\nReprints recorded with a reason | 3\nFinished jobs labelled for collection | 2\nGuillotine and machine guards working | 5 | critical',
  'Visita de calidad de impresión',E'La aprobación del arte se guarda con cada trabajo | 5 | critical\nLos colores coinciden con la prueba | 4\nCorte y plegado dentro de la tolerancia | 4\nReimpresiones anotadas con su motivo | 3\nTrabajos terminados etiquetados para recoger | 2\nProtecciones de guillotina y máquinas en funcionamiento | 5 | critical'),
 ('inspection','education','Teaching standards visit',E'Trainer qualified for the course taught | 5 | critical\nLesson follows the course plan | 4\nAttendance taken | 3\nStudents'' work marked and returned | 3\nComplaints answered in time | 3\nEmergency contacts on file for every student | 5 | critical',
  'Visita de calidad docente',E'Docente cualificado para el curso que imparte | 5 | critical\nLa clase sigue el plan del curso | 4\nSe pasa lista | 3\nTrabajos corregidos y devueltos | 3\nReclamaciones contestadas a tiempo | 3\nContactos de emergencia de cada estudiante en su ficha | 5 | critical'),
 ('inspection','services','Job quality visit',E'Technician arrived in the agreed time | 3\nWork done as written on the job | 5 | critical\nPhotos taken before and after | 3\nSite left clean | 2\nCustomer signed it off | 4\nFollow-up under warranty arranged if needed | 3',
  'Visita de calidad del servicio',E'El técnico llegó en el plazo acordado | 3\nTrabajo hecho según la orden | 5 | critical\nFotos de antes y después | 3\nLugar limpio al terminar | 2\nEl cliente dio su conformidad | 4\nSeguimiento en garantía organizado si hace falta | 3')
;

-- ---------- 9. Closing a branch: what it still holds counts ----------
do $$ declare src text := pg_get_functiondef('public.close_branch(uuid)'::regprocedure); mark text := '  if exists (select 1 from statements s where s.branch_id = p_branch'; begin
  if position(mark in src) = 0 then raise exception 'close_branch no longer reads as expected'; end if;
  execute replace(src, mark, $q$  if exists (select 1 from (select item_id from stock_movements where branch_id = p_branch group by item_id having sum(qty) <> 0) k) then raise exception 'there is still stock at this branch'; end if;
  if exists (select 1 from stock_transfers where p_branch in (from_branch, to_branch) and status = 'on_the_way') then raise exception 'there is stock on its way to or from this branch'; end if;
$q$ || mark); end $$;
