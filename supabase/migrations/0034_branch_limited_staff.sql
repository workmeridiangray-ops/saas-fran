-- People limited to a branch, brand or region could not read anything that belongs to the whole company
-- (courses, documents, checklists, inspection templates, suppliers, items, approval rules), could not add to
-- records they can see (comments, order lines, receipts, decisions), and could not see their own team's leave.
-- has_perm() compares a record's branch with the person's branches; these records have no branch to compare.

-- Holds the permission somewhere in the company, whatever their branches. Only for records that belong to no
-- branch, or together with a check that the parent record is visible. Never on its own for branch data.
create or replace function app.can_anywhere(p_company uuid, p_res text, p_act text) returns boolean
language sql stable security definer set search_path = public, app as $$
  select exists (select 1 from memberships m
    join membership_roles mr on mr.membership_id = m.id and mr.company_id = m.company_id
    join roles r on r.id = mr.role_id and r.company_id = m.company_id
    join companies c on c.id = m.company_id
    cross join lateral jsonb_array_elements(r.grants) g
    where m.company_id = p_company and m.user_id = auth.uid() and m.status = 'active' and c.status <> 'closed'
      and (c.status <> 'suspended' or p_res = 'billing' or p_act = 'view')
      and g->>'resource' in ('*', p_res) and (g->'actions' = '"*"'::jsonb or g->'actions' ? p_act)
      and coalesce((g->>'ownOnly')::boolean, false) = false) $$;

-- The permission over a colleague: company-wide, or at a branch or region that colleague is limited to.
-- Someone who works everywhere is managed only by people with no limits.
create or replace function app.has_perm_over(p_company uuid, p_res text, p_act text, p_user uuid) returns boolean
language sql stable security definer set search_path = public, app as $$
  select app.has_perm(p_company, p_res, p_act)
    or exists (select 1 from memberships m cross join lateral unnest(m.branch_ids) b where m.company_id = p_company and m.user_id = p_user and app.has_perm(p_company, p_res, p_act, null, null, b))
    or exists (select 1 from memberships m cross join lateral unnest(m.region_ids) g where m.company_id = p_company and m.user_id = p_user and cardinality(m.branch_ids) = 0 and app.has_perm(p_company, p_res, p_act, null, g)) $$;
grant execute on function app.can_anywhere(uuid, text, text), app.has_perm_over(uuid, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------- records of the whole company: reading
do $$ declare r record; begin
  for r in select * from (values ('checklist_templates','tasks'),('inspection_templates','inspections'),('documents','documents'),('courses','training'),
      ('suppliers','purchasing'),('catalog_items','purchasing'),('custom_reports','reports')) v(t, res) loop
    execute format('alter policy %I on public.%I using (app.can_anywhere(company_id, %L, ''view'') or app.support_can_read(company_id))', r.t || '_sel', r.t, r.res);
  end loop; end $$;
-- Whoever can ask for something needs the rules, or their request can't be sent to anyone.
alter policy approval_rules_sel on public.approval_rules using (app.can_anywhere(company_id, 'approvals', 'view') or app.can_anywhere(company_id, 'purchasing', 'create') or app.support_can_read(company_id));
alter policy runs_ins on public.report_runs with check (run_by = auth.uid() and app.can_anywhere(company_id, 'reports', 'export'));
alter policy runs_sel on public.report_runs using (app.has_perm(company_id, 'reports', 'view') or (run_by = auth.uid() and app.is_member(company_id)));

-- ---------------------------------------------------------------- parts of a record they can see
-- The parent is read under the person's own limits, so this reaches no further than the parent does.
-- Not document versions: the document belongs to everyone, so changing it stays with people who have no limits.
do $$ declare p record; parent text; fk text; seen text; begin
  for p in select polrelid::regclass::text t, polname n, polcmd c, pg_get_expr(polqual, polrelid) q, pg_get_expr(polwithcheck, polrelid) w from pg_policy
    where polrelid::regclass::text in ('task_comments','requisition_lines','po_lines','goods_receipts','receipt_lines','ticket_comments','project_items','applicant_checks','agreement_fees')
      and polcmd in ('a', 'w') loop
    seen := substring(coalesce(p.q, p.w) from '(EXISTS \( SELECT 1\s+FROM \w+ p\s+WHERE \(\(p\.id = \w+\.\w+\) AND \(p\.company_id = \w+\.company_id\)\)\))');
    if seen is null then raise exception 'unexpected policy % on %', p.n, p.t; end if;
    p.w := regexp_replace(p.w, 'app\.has_perm\(company_id,', 'app.can_anywhere(company_id,', 'g');
    p.q := regexp_replace(p.q, 'app\.has_perm\(company_id,', 'app.can_anywhere(company_id,', 'g');
    if p.c = 'a' then execute format('alter policy %I on public.%I with check (%s)', p.n, p.t, p.w);
    else execute format('alter policy %I on public.%I using (%s) with check (%s and %s)', p.n, p.t, p.q, seen, p.w); end if;
  end loop; end $$;
create or replace function app.secure_child(t text, parent text, fk text, res text) returns void language plpgsql as $$
declare seen text := format('exists (select 1 from public.%I p where p.id = %I.%I and p.company_id = %I.company_id)', parent, t, fk, t);
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('create policy %I on public.%I for select using (%s)', t||'_sel', t, seen);
  execute format('create policy %I on public.%I for insert with check (%s and app.can_anywhere(company_id,%L,''create''))', t||'_ins', t, seen, res);
  execute format('create policy %I on public.%I for update using (%s and app.can_anywhere(company_id,%L,''edit'')) with check (%s and app.can_anywhere(company_id,%L,''edit''))', t||'_upd', t, seen, res, seen, res);
end $$;

-- ---------------------------------------------------------------- approvals
-- Covering today for someone whose branches include this one.
create or replace function app.covers_today(p_company uuid, p_branch uuid) returns boolean
language sql stable security definer set search_path = public, app as $$
  select exists (select 1 from approval_cover c where c.company_id = p_company and c.to_user = auth.uid() and c.ended_at is null and app.is_member(p_company)
    and app.today(p_company) between c.from_date and c.to_date and app.can_approve(p_company, c.from_user) and app.member_covers(p_company, c.from_user, p_branch)) $$;
grant execute on function app.covers_today(uuid, uuid) to authenticated;
alter policy approval_requests_sel on public.approval_requests using (app.has_perm(company_id, 'approvals', 'view', null, null, branch_id) or (requester_id = auth.uid() and app.is_member(company_id))
  or app.covers_today(company_id, branch_id) or app.support_can_read(company_id));
alter policy approval_decisions_ins on public.approval_decisions with check (decided_by = auth.uid() and app.can_anywhere(company_id, 'approvals', 'approve') and exists (
  select 1 from public.approval_requests r where r.id = request_id and r.company_id = approval_decisions.company_id
    and (app.has_perm(r.company_id, 'approvals', 'approve', null, null, r.branch_id) or app.covers_today(r.company_id, r.branch_id))));

-- ---------------------------------------------------------------- suppliers' quotes and invoices follow their request or order
alter policy quotes_sel on public.quotes using (app.has_perm(company_id, 'purchasing', 'view') or app.support_can_read(company_id)
  or (app.can_anywhere(company_id, 'purchasing', 'view') and exists (select 1 from public.quote_requests q where q.id = request_id)));
alter policy quotes_ins on public.quotes with check (app.can_anywhere(company_id, 'purchasing', 'create') and exists (select 1 from public.quote_requests q where q.id = request_id and q.company_id = quotes.company_id));
alter policy quotes_upd on public.quotes using (app.can_anywhere(company_id, 'purchasing', 'edit') and exists (select 1 from public.quote_requests q where q.id = request_id and q.company_id = quotes.company_id))
  with check (app.can_anywhere(company_id, 'purchasing', 'edit') and exists (select 1 from public.quote_requests q where q.id = request_id and q.company_id = quotes.company_id));
alter policy supplier_invoices_sel on public.supplier_invoices using (app.has_perm(company_id, 'purchasing', 'view') or app.support_can_read(company_id)
  or (app.can_anywhere(company_id, 'purchasing', 'view') and exists (select 1 from public.purchase_orders o where o.id = po_id)));
alter policy supplier_invoices_ins on public.supplier_invoices with check (app.has_perm(company_id, 'purchasing', 'create')
  or (app.can_anywhere(company_id, 'purchasing', 'create') and exists (select 1 from public.purchase_orders o where o.id = po_id and o.company_id = supplier_invoices.company_id)));
alter policy supplier_invoices_upd on public.supplier_invoices using (app.has_perm(company_id, 'purchasing', 'edit')
  or (app.can_anywhere(company_id, 'purchasing', 'edit') and exists (select 1 from public.purchase_orders o where o.id = po_id and o.company_id = supplier_invoices.company_id)))
  with check (app.has_perm(company_id, 'purchasing', 'edit')
  or (app.can_anywhere(company_id, 'purchasing', 'edit') and exists (select 1 from public.purchase_orders o where o.id = po_id and o.company_id = supplier_invoices.company_id)));

-- ---------------------------------------------------------------- records about a colleague
alter policy leave_sel on public.leave_requests using (user_id = auth.uid() or app.has_perm_over(company_id, 'people', 'view', user_id));
alter policy leave_upd on public.leave_requests using ((user_id = auth.uid() and status = 'pending') or app.has_perm_over(company_id, 'people', 'approve', user_id))
  with check ((user_id = auth.uid() and status in ('pending', 'cancelled')) or (user_id <> auth.uid() and app.has_perm_over(company_id, 'people', 'approve', user_id)));
alter policy enrol_sel on public.enrolments using (user_id = auth.uid() or app.has_perm_over(company_id, 'training', 'edit', user_id));
alter policy enrol_ins on public.enrolments with check (app.has_perm_over(company_id, 'training', 'assign', user_id));
alter policy enrol_upd on public.enrolments using (user_id = auth.uid() or app.has_perm_over(company_id, 'training', 'edit', user_id)) with check (user_id = auth.uid() or app.has_perm_over(company_id, 'training', 'edit', user_id));
alter policy qualifications_sel on public.qualifications using (user_id = auth.uid() or app.has_perm_over(company_id, 'industry', 'view', user_id) or app.support_can_read(company_id));
alter policy qualifications_ins on public.qualifications with check (app.has_perm_over(company_id, 'industry', 'create', user_id));
alter policy qualifications_upd on public.qualifications using (app.has_perm_over(company_id, 'industry', 'edit', user_id)) with check (app.has_perm_over(company_id, 'industry', 'edit', user_id));
alter policy staff_numbers_sel on public.staff_numbers using (user_id = auth.uid() or app.has_perm_over(company_id, 'people', 'edit', user_id));
do $$ declare d text := pg_get_functiondef('public.set_staff_number(uuid,uuid,text)'::regprocedure); n text; begin
  n := replace(d, 'app.has_perm(p_company, ''people'', ''edit'')', 'app.has_perm_over(p_company, ''people'', ''edit'', p_user)');
  if n = d then raise exception 'set_staff_number has changed: update this step'; end if; execute n; end $$;
-- A decision at a branch the person doesn't work at counts as theirs only through cover, and is recorded that way.
do $$ declare d text := pg_get_functiondef('app.check_decision()'::regprocedure); n text; begin
  n := replace(d, 'if own_step and (r.amount_minor', 'own_step := own_step and app.member_covers(r.company_id, auth.uid(), r.branch_id);' || chr(10) || '  if own_step and (r.amount_minor');
  if n = d then raise exception 'check_decision has changed: update this step'; end if; execute n; end $$;

-- ---------------------------------------------------------------- tell only the people who can act
drop function public.notify_role(uuid, uuid, text, text, text);
-- Everyone with this role who covers the branch. If nobody does, the company's owners hear about it instead of no one.
create function public.notify_role(p_company uuid, p_role uuid, p_title text, p_body text, p_href text, p_branch uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not app.is_member(p_company) then raise exception 'not a member of this company' using errcode = '42501'; end if;
  if p_href is not null and left(p_href, 1) <> '/' then raise exception 'links must stay inside the app'; end if;
  insert into notifications(company_id, user_id, title, body, href)
  select p_company, m.user_id, left(p_title, 200), left(coalesce(p_body, ''), 500), p_href from memberships m join membership_roles mr on mr.membership_id = m.id
   where m.company_id = p_company and m.status = 'active' and mr.role_id = p_role and m.user_id <> auth.uid() and app.member_covers(p_company, m.user_id, p_branch);
  get diagnostics n = row_count; if n > 0 then return n; end if;
  insert into notifications(company_id, user_id, title, body, href)
  select distinct p_company, m.user_id, left(p_title, 200), left(coalesce(p_body, ''), 500), p_href from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id
   where m.company_id = p_company and m.status = 'active' and m.user_id <> auth.uid() and r.grants @> '[{"resource":"*","actions":"*"}]' and app.member_covers(p_company, m.user_id, null);
  get diagnostics n = row_count; return n;
end $$;
-- Everyone who holds a permission over this colleague: at one of their branches, in their region, or with no limits.
create function public.notify_managers(p_company uuid, p_about uuid, p_res text, p_act text, p_title text, p_body text, p_href text) returns int
language plpgsql security definer set search_path = public as $$
declare n int; who memberships;
begin
  select * into who from memberships where company_id = p_company and user_id = p_about;
  if not app.is_member(p_company) or who.id is null then raise exception 'not a member of this company' using errcode = '42501'; end if;
  if left(p_href, 1) <> '/' then raise exception 'links must stay inside the app'; end if;
  insert into notifications(company_id, user_id, title, body, href)
  select distinct p_company, m.user_id, left(p_title, 200), left(coalesce(p_body, ''), 500), p_href from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id
    cross join lateral jsonb_array_elements(r.grants) g
   where m.company_id = p_company and m.status = 'active' and m.external_kind is null and m.user_id not in (auth.uid(), p_about)
     and g->>'resource' in ('*', p_res) and (g->'actions' = '"*"'::jsonb or g->'actions' ? p_act) and coalesce((g->>'ownOnly')::boolean, false) = false
     and (app.member_covers(p_company, m.user_id, null) or exists (select 1 from unnest(who.branch_ids) b where app.member_covers(p_company, m.user_id, b))
       or (cardinality(who.branch_ids) = 0 and cardinality(m.branch_ids) = 0 and cardinality(m.brand_ids) = 0 and exists (select 1 from unnest(who.region_ids) x where m.region_ids && app.region_chain(x))));
  get diagnostics n = row_count; return n;
end $$;
revoke all on function public.notify_role(uuid, uuid, text, text, text, uuid), public.notify_managers(uuid, uuid, text, text, text, text, text) from public;
grant execute on function public.notify_role(uuid, uuid, text, text, text, uuid), public.notify_managers(uuid, uuid, text, text, text, text, text) to authenticated;
