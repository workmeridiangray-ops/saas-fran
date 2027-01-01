-- Who a document is for, moving equipment, disputed inspections, practical sign-off, availability and staffing,
-- major incidents, branch services and files, and reopening a paused branch.

create function app.notify_covering(p_company uuid, p_branches uuid[], p_res text, p_act text, p_title text, p_body text, p_href text) returns int language plpgsql security definer set search_path = public as $$
declare n int; begin
  insert into notifications(company_id, user_id, title, body, href)
  select distinct p_company, m.user_id, left(p_title, 200), left(coalesce(p_body, ''), 500), p_href from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id cross join lateral jsonb_array_elements(r.grants) g
   where m.company_id = p_company and m.status = 'active' and m.external_kind is null and m.user_id is distinct from auth.uid() and g->>'resource' in ('*', p_res) and (g->'actions' = '"*"'::jsonb or g->'actions' ? p_act) and coalesce((g->>'ownOnly')::boolean, false) = false
     and exists (select 1 from unnest(p_branches) b where app.member_covers(p_company, m.user_id, b));
  get diagnostics n = row_count; return n; end $$;
revoke all on function app.notify_covering(uuid, uuid[], text, text, text, text, text) from public, authenticated;

-- 1. Documents: an empty list means everyone ------------------------------------------------------------
alter table public.documents add column branch_ids uuid[] not null default '{}', add column role_ids uuid[] not null default '{}', add column effective_on date, add column course_id uuid, add foreign key (course_id, company_id) references public.courses(id, company_id);
create function app.document_reaches(p_company uuid, p_user uuid, p_branches uuid[], p_roles uuid[]) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.company_id = p_company and m.user_id = p_user and m.status = 'active'
    and (cardinality(p_roles) = 0 or exists (select 1 from membership_roles mr where mr.membership_id = m.id and mr.role_id = any (p_roles)))
    and (cardinality(p_branches) = 0 or exists (select 1 from unnest(p_branches) b where app.member_covers(p_company, p_user, b)))) $$;
create function app.check_audience() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if exists (select 1 from unnest(new.branch_ids) x where not exists (select 1 from branches b where b.id = x and b.company_id = new.company_id)) or exists (select 1 from unnest(new.role_ids) x where not exists (select 1 from roles r where r.id = x and r.company_id = new.company_id)) then raise exception 'choose branches and roles from this company'; end if;
  return new; end $$;
create trigger check_audience before insert or update of branch_ids, role_ids on public.documents for each row execute function app.check_audience();
drop policy documents_sel on public.documents;
create policy documents_sel on public.documents for select using ((app.can_anywhere(company_id, 'documents', 'view') and (app.has_perm(company_id, 'documents', 'edit') or app.document_reaches(company_id, auth.uid(), branch_ids, role_ids))) or app.support_can_read(company_id));
create function public.document_people(p_doc uuid) returns table(user_id uuid, name text) language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(nullif(p.display_name, ''), p.email) from documents d join memberships m on m.company_id = d.company_id and m.status = 'active' join profiles p on p.id = m.user_id
   where d.id = p_doc and app.is_member(d.company_id) and (app.has_perm(d.company_id, 'documents', 'edit') or app.document_reaches(d.company_id, auth.uid(), d.branch_ids, d.role_ids)) and app.document_reaches(d.company_id, m.user_id, d.branch_ids, d.role_ids) order by 2 $$;
create function public.notify_document(p_doc uuid, p_retrain boolean) returns int language plpgsql security definer set search_path = public as $$
declare d documents; n int; begin
  select * into d from documents where id = p_doc;
  if d.id is null or not app.has_perm(d.company_id, 'documents', 'edit') then raise exception 'you cannot publish this document' using errcode = '42501'; end if; if d.status <> 'published' then raise exception 'publish the document first'; end if;
  insert into notifications(company_id, user_id, title, body, href) select d.company_id, x.user_id, left('Updated: ' || d.title, 200), 'Please read and acknowledge the new version.', '/knowledge/' || d.id from document_people(p_doc) x where x.user_id <> auth.uid(); get diagnostics n = row_count;
  if p_retrain and d.course_id is not null then
    if not app.has_perm(d.company_id, 'training', 'assign') then raise exception 'you cannot assign training' using errcode = '42501'; end if;
    insert into enrolments(company_id, course_id, user_id) select d.company_id, d.course_id, x.user_id from document_people(p_doc) x on conflict (course_id, user_id) do update set status = 'assigned', attempts = 0, score = null, completed_at = null, expires_at = null;
    insert into notifications(company_id, user_id, title, body, href) select d.company_id, x.user_id, 'Training assigned', '', '/training/' || d.course_id from document_people(p_doc) x where x.user_id <> auth.uid();
  end if; return n; end $$;

-- 2. Equipment moves ------------------------------------------------------------------------------------
create table public.asset_moves (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id), asset_id uuid not null, from_branch uuid not null, to_branch uuid not null, note text not null default '', moved_by uuid, moved_at timestamptz not null default now(),
  foreign key (asset_id, company_id) references public.assets(id, company_id) on delete cascade, foreign key (from_branch, company_id) references public.branches(id, company_id), foreign key (to_branch, company_id) references public.branches(id, company_id));
create index on public.asset_moves(asset_id, moved_at desc); alter table public.asset_moves enable row level security;
create policy asset_moves_sel on public.asset_moves for select using (exists (select 1 from assets a where a.id = asset_id)); grant select on public.asset_moves to authenticated;
create function public.move_asset(p_asset uuid, p_to uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare a assets; b branches; begin
  select * into a from assets where id = p_asset for update; select * into b from branches where id = p_to;
  if a.id is null or b.id is null or b.company_id <> a.company_id or not app.has_perm(a.company_id, 'assets', 'edit', null, null, a.branch_id) or not app.has_perm(a.company_id, 'assets', 'edit', null, null, p_to) then raise exception 'you need to look after equipment at both branches' using errcode = '42501'; end if;
  if a.status = 'disposed' then raise exception 'this equipment has been disposed of'; end if; if a.branch_id = p_to then raise exception 'it is already at that branch'; end if; if b.status in ('closed', 'closing') then raise exception 'that branch is closed or closing'; end if;
  update assets set branch_id = p_to where id = p_asset; insert into asset_moves(company_id, asset_id, from_branch, to_branch, note, moved_by) values (a.company_id, p_asset, a.branch_id, p_to, left(coalesce(p_note, ''), 500), auth.uid());
  perform app.notify_covering(a.company_id, array[p_to], 'assets', 'edit', 'Equipment moved to ' || b.name || ': ' || a.name, p_note, '/assets/' || p_asset); end $$;

-- 3. Disputed inspections -------------------------------------------------------------------------------
alter table public.inspections add column set_aside boolean not null default false;
create table public.inspection_disputes (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id), inspection_id uuid not null, reason text not null check (length(trim(reason)) between 5 and 2000), raised_by uuid not null, raised_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'kept', 'set_aside')), decision text, decided_by uuid, decided_at timestamptz, check ((status = 'open') = (decided_at is null)), foreign key (inspection_id, company_id) references public.inspections(id, company_id) on delete cascade);
create unique index inspection_disputes_one_open on public.inspection_disputes(inspection_id) where status = 'open'; alter table public.inspection_disputes enable row level security;
create policy inspection_disputes_sel on public.inspection_disputes for select using (exists (select 1 from inspections i where i.id = inspection_id)); grant select on public.inspection_disputes to authenticated;
create function public.dispute_inspection(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare i inspections; begin select * into i from inspections where id = p_id for update;
  if i.id is null or not app.has_perm(i.company_id, 'inspections', 'view', null, null, i.branch_id) then raise exception 'you cannot open this inspection' using errcode = '42501'; end if;
  if i.status <> 'completed' or i.set_aside then raise exception 'only a finished result can be disputed'; end if; if i.completed_at < now() - interval '60 days' then raise exception 'a result can be disputed for 60 days'; end if; if length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'say what you think is wrong'; end if;
  insert into inspection_disputes(company_id, inspection_id, reason, raised_by) values (i.company_id, p_id, left(trim(p_reason), 2000), auth.uid());
  perform app.notify_covering(i.company_id, array[i.branch_id], 'inspections', 'approve', 'Inspection result disputed', p_reason, '/inspections/' || p_id); exception when unique_violation then raise exception 'this result is already disputed'; end $$;
create function public.decide_dispute(p_id uuid, p_set_aside boolean, p_note text) returns uuid language plpgsql security definer set search_path = public as $$
declare d inspection_disputes; i inspections; again uuid; begin select * into d from inspection_disputes where id = p_id for update; select * into i from inspections where id = d.inspection_id for update;
  if d.id is null or not app.has_perm(i.company_id, 'inspections', 'approve', null, null, i.branch_id) then raise exception 'you cannot decide this dispute' using errcode = '42501'; end if; if d.status <> 'open' then raise exception 'this dispute has already been decided'; end if;
  if auth.uid() in (d.raised_by, i.inspector_id) then raise exception 'someone else must decide: not the person who raised it, nor the inspector'; end if; if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'give a reason so they know why'; end if;
  update inspection_disputes set status = case when p_set_aside then 'set_aside' else 'kept' end, decision = left(trim(p_note), 2000), decided_by = auth.uid(), decided_at = now() where id = p_id;
  if p_set_aside then update inspections set set_aside = true where id = i.id; insert into inspections(company_id, branch_id, template_id, inspector_id, scheduled_for) values (i.company_id, i.branch_id, i.template_id, i.inspector_id, app.today(i.company_id) + 7) returning id into again; end if;
  insert into notifications(company_id, user_id, title, body, href) select distinct i.company_id, u, case when p_set_aside then 'Disputed result set aside' else 'Disputed result kept' end, left(p_note, 300), '/inspections/' || i.id from unnest(array[d.raised_by, i.inspector_id]) u; return again; end $$;

-- 4. Practical sign-off: passing the quiz isn't enough when a course needs to be shown in practice --------
alter table public.courses add column practical text not null default '' check (length(practical) <= 4000);
alter table public.enrolments add column practical_by uuid, add column practical_at timestamptz, add column practical_note text not null default '';
alter table public.enrolments drop constraint enrolments_status_check, add constraint enrolments_status_check check (status in ('assigned', 'passed', 'failed', 'practical'));
create function app.needs_practical() returns trigger language plpgsql security definer set search_path = public as $$
declare signing boolean := coalesce(current_setting('app.signing_practical', true), '') = 'on'; begin
  if not signing then
    if tg_op = 'INSERT' or new.status in ('assigned', 'failed') then new.practical_by := null; new.practical_at := null; if new.status <> 'practical' then new.practical_note := ''; end if;
    elsif (new.practical_by, new.practical_at) is distinct from (old.practical_by, old.practical_at) then raise exception 'a trainer signs this off'; end if;
    if new.status = 'passed' and new.practical_by is null and (tg_op = 'INSERT' or old.status <> 'passed') and exists (select 1 from courses c where c.id = new.course_id and c.practical <> '') then new.status := 'practical'; new.completed_at := null; new.expires_at := null; end if;
  end if; return new; end $$;
create trigger aa_needs_practical before insert or update on public.enrolments for each row execute function app.needs_practical();
create function public.sign_practical(p_enrolment uuid, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare e enrolments; c courses; begin select * into e from enrolments where id = p_enrolment for update; select * into c from courses where id = e.course_id;
  if e.id is null or e.user_id = auth.uid() or not app.has_perm_over(e.company_id, 'training', 'assign', e.user_id) then raise exception 'you cannot sign off this person' using errcode = '42501'; end if; if e.status <> 'practical' then raise exception 'this person is not waiting for a practical check'; end if;
  if not p_ok and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'say what to practise'; end if; perform set_config('app.signing_practical', 'on', true);
  if p_ok then update enrolments set status = 'passed', practical_by = auth.uid(), practical_at = now(), practical_note = left(coalesce(p_note, ''), 500), completed_at = now(), expires_at = now() + make_interval(days => c.validity_days) where id = e.id; else update enrolments set practical_note = left(trim(p_note), 500) where id = e.id; end if;
  perform set_config('app.signing_practical', '', true);
  insert into notifications(company_id, user_id, title, body, href) values (e.company_id, e.user_id, case when p_ok then 'Practical check passed' else 'Practical check: not yet' end, left(c.title || case when coalesce(p_note, '') = '' then '' else ': ' || p_note end, 300), '/training/' || e.course_id); end $$;

-- 5. Availability and minimum staffing ------------------------------------------------------------------
create table public.staff_availability (company_id uuid not null references public.companies(id), user_id uuid not null, weekday int not null check (weekday between 1 and 7), can_work boolean not null, from_time time, to_time time, primary key (company_id, user_id, weekday), check (can_work = (from_time is not null and to_time is not null)), check (from_time is null or from_time < to_time));
create table public.branch_staffing (company_id uuid not null references public.companies(id), branch_id uuid not null, weekday int not null check (weekday between 1 and 7), needed int not null check (needed between 1 and 200), primary key (branch_id, weekday), foreign key (branch_id, company_id) references public.branches(id, company_id) on delete cascade);
alter table public.staff_availability enable row level security; alter table public.branch_staffing enable row level security;
create policy staff_availability_sel on public.staff_availability for select using (user_id = auth.uid() or app.has_perm_over(company_id, 'people', 'view', user_id) or app.support_can_read(company_id));
create policy staff_availability_own on public.staff_availability for all using (user_id = auth.uid() and app.is_member(company_id)) with check (user_id = auth.uid() and app.is_member(company_id));
create policy branch_staffing_sel on public.branch_staffing for select using (app.has_perm(company_id, 'people', 'view', null, null, branch_id) or app.support_can_read(company_id));
create policy branch_staffing_all on public.branch_staffing for all using (app.has_perm(company_id, 'people', 'edit', null, null, branch_id)) with check (app.has_perm(company_id, 'people', 'edit', null, null, branch_id));
grant select, insert, update, delete on public.staff_availability, public.branch_staffing to authenticated;

-- 6. Major incidents ------------------------------------------------------------------------------------
create table public.major_incidents (ticket_id uuid primary key, company_id uuid not null references public.companies(id), title text not null, impact text not null check (length(trim(impact)) >= 5), stage text not null default 'looking' check (stage in ('looking', 'known', 'watching', 'over')), branch_ids uuid[] not null check (cardinality(branch_ids) > 0), lead_id uuid not null, declared_by uuid not null, declared_at timestamptz not null default now(), ended_at timestamptz, review text, check ((stage = 'over') = (ended_at is not null)), check (stage <> 'over' or length(trim(coalesce(review, ''))) >= 5), unique (ticket_id, company_id), foreign key (ticket_id, company_id) references public.tickets(id, company_id) on delete cascade);
create table public.incident_updates (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id), ticket_id uuid not null, stage text not null, body text not null check (length(trim(body)) between 3 and 2000), author_id uuid not null, at timestamptz not null default now(), foreign key (ticket_id, company_id) references public.major_incidents(ticket_id, company_id) on delete cascade);
create index on public.incident_updates(ticket_id, at); alter table public.major_incidents enable row level security; alter table public.incident_updates enable row level security;
create policy major_incidents_sel on public.major_incidents for select using (exists (select 1 from unnest(branch_ids) b where app.has_perm(company_id, 'tickets', 'view', null, null, b)) or app.support_can_read(company_id));
create policy incident_updates_sel on public.incident_updates for select using (exists (select 1 from major_incidents m where m.ticket_id = incident_updates.ticket_id)); grant select on public.major_incidents, public.incident_updates to authenticated;
create trigger audit_major_incidents after insert or update or delete on public.major_incidents for each row execute function app.audit();
create function public.declare_incident(p_ticket uuid, p_impact text, p_branches uuid[], p_lead uuid) returns void language plpgsql security definer set search_path = public as $$
declare k tickets; begin select * into k from tickets where id = p_ticket for update;
  if k.id is null or not app.has_perm(k.company_id, 'tickets', 'edit', null, null, k.branch_id) then raise exception 'you cannot declare this' using errcode = '42501'; end if; if k.status in ('resolved', 'closed') then raise exception 'this ticket is already resolved'; end if; if coalesce(cardinality(p_branches), 0) = 0 then raise exception 'choose the branches affected'; end if;
  if length(trim(coalesce(p_impact, ''))) < 5 then raise exception 'say what is affected'; end if; if exists (select 1 from unnest(p_branches) x where not exists (select 1 from branches b where b.id = x and b.company_id = k.company_id) or not app.has_perm(k.company_id, 'tickets', 'edit', null, null, x)) then raise exception 'choose branches you look after'; end if;
  if not exists (select 1 from memberships where company_id = k.company_id and user_id = p_lead and status = 'active' and external_kind is null) then raise exception 'choose who leads the response'; end if; if exists (select 1 from major_incidents where ticket_id = p_ticket) then raise exception 'this is already a major incident'; end if;
  insert into major_incidents(ticket_id, company_id, title, impact, branch_ids, lead_id, declared_by) values (p_ticket, k.company_id, k.title, trim(p_impact), p_branches, p_lead, auth.uid()); insert into incident_updates(company_id, ticket_id, stage, body, author_id) values (k.company_id, p_ticket, 'looking', trim(p_impact), auth.uid());
  update tickets set priority = 'urgent', status = 'in_progress', assignee_id = p_lead where id = p_ticket; perform app.notify_covering(k.company_id, p_branches, 'tickets', 'view', 'Major incident: ' || k.title, p_impact, '/tickets/incidents/' || p_ticket); end $$;
create function public.update_incident(p_ticket uuid, p_stage text, p_body text, p_review text) returns void language plpgsql security definer set search_path = public as $$
declare m major_incidents; k tickets; begin select * into m from major_incidents where ticket_id = p_ticket for update; select * into k from tickets where id = p_ticket;
  if m.ticket_id is null or not (m.lead_id = auth.uid() and app.is_member(m.company_id) or app.has_perm(m.company_id, 'tickets', 'edit', null, null, k.branch_id)) then raise exception 'you cannot update this incident' using errcode = '42501'; end if; if m.stage = 'over' then raise exception 'this incident is over'; end if;
  if p_stage not in ('looking', 'known', 'watching', 'over') then raise exception 'unknown status'; end if; if length(trim(coalesce(p_body, ''))) < 3 then raise exception 'write an update'; end if; if p_stage = 'over' and length(trim(coalesce(p_review, ''))) < 5 then raise exception 'say what caused it and what will change'; end if;
  insert into incident_updates(company_id, ticket_id, stage, body, author_id) values (m.company_id, p_ticket, p_stage, left(trim(p_body), 2000), auth.uid()); update major_incidents set stage = p_stage, ended_at = case when p_stage = 'over' then now() end, review = case when p_stage = 'over' then trim(p_review) end where ticket_id = p_ticket;
  if p_stage = 'over' then update tickets set status = 'resolved', resolution = left(trim(p_review), 2000), resolved_at = now() where id = p_ticket and status not in ('resolved', 'closed'); end if;
  perform app.notify_covering(m.company_id, m.branch_ids, 'tickets', 'view', case when p_stage = 'over' then 'Incident over: ' else 'Incident update: ' end || m.title, p_body, '/tickets/incidents/' || p_ticket); end $$;

-- 7. Branch services, files, and reopening --------------------------------------------------------------
alter table public.branches add column services text[] not null default '{}' check (cardinality(services) <= 30);
create or replace function app.attachable() returns text[] language sql immutable as $$ select array['tasks','approval_requests','findings','corrective_actions','tickets','goods_receipts','requisitions','projects','project_items','applicants','agreements','supplier_invoices','quotes','quote_requests','campaigns','campaign_branches','jobs','assets','staff_private','branches','documents'] $$;
create or replace function public.launch_project(p_project uuid) returns void language plpgsql security definer set search_path = public as $$
declare p projects; req int; undone int; blocked int;
begin
  select * into p from projects where id = p_project for update;
  if p.id is null or not app.has_perm(p.company_id, 'projects', 'approve', null, null, p.branch_id) then raise exception 'you cannot approve this launch' using errcode = '42501'; end if;
  if p.status <> 'planning' and p.status <> 'in_progress' then raise exception 'this project is already %', p.status; end if;
  select count(*) filter (where required), count(*) filter (where required and status <> 'done'), count(*) filter (where status = 'blocked') into req, undone, blocked from project_items where project_id = p_project;
  if req = 0 then raise exception 'add the items that must be done before opening'; end if;
  if undone > 0 then raise exception '% required item(s) are not finished', undone; end if;
  if blocked > 0 then raise exception '% item(s) are blocked', blocked; end if;
  update projects set status = 'launched', launched_at = now() where id = p_project;
  if p.branch_id is not null then update branches set status = 'active' where id = p.branch_id and status in ('planned', 'opening', 'suspended'); end if;
end $$;
do $$ declare f text; begin foreach f in array array['public.document_people(uuid)', 'public.notify_document(uuid, boolean)', 'public.move_asset(uuid, uuid, text)', 'public.dispute_inspection(uuid, text)', 'public.decide_dispute(uuid, boolean, text)', 'public.sign_practical(uuid, boolean, text)', 'public.declare_incident(uuid, text, uuid[], uuid)', 'public.update_incident(uuid, text, text, text)'] loop execute format('revoke all on function %s from public', f); execute format('grant execute on function %s to authenticated', f); end loop; end $$;
