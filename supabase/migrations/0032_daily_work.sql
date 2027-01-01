-- Does this person, an active insider, work at (or over) this branch? A region covers the regions under it. No branch means company-wide.
create or replace function app.member_covers(p_company uuid, p_user uuid, p_branch uuid) returns boolean language sql stable security definer set search_path = public, app as $$
  select exists (select 1 from memberships m left join branches b on b.id = p_branch and b.company_id = p_company
    where m.company_id = p_company and m.user_id = p_user and m.status = 'active' and m.external_kind is null and (p_branch is null or b.id is not null)
      and (cardinality(m.branch_ids) = 0 or coalesce(b.id = any (m.branch_ids), false)) and (cardinality(m.brand_ids) = 0 or coalesce(b.brand_id = any (m.brand_ids), false))
      and (cardinality(m.region_ids) = 0 or coalesce(m.region_ids && app.region_chain(b.region_id), false))) $$;
revoke all on function app.member_covers(uuid, uuid, uuid) from public;
create or replace function app.i_cover(p_company uuid, p_branch uuid) returns boolean language sql stable security definer set search_path = public as $$ select app.member_covers(p_company, auth.uid(), p_branch) $$;
create or replace function app.company_open(p_company uuid) returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from companies where id = p_company and status not in ('suspended', 'closed')) $$;
revoke all on function app.i_cover(uuid, uuid), app.company_open(uuid) from public; grant execute on function app.i_cover(uuid, uuid), app.company_open(uuid) to authenticated;

-- Announcements used the region itself and missed managers of the region above it.
create or replace function app.sees_announcement(p_company uuid, p_branches uuid[]) returns boolean language sql stable security definer set search_path = public as $$
  select case when p_branches = '{}' then exists (select 1 from memberships m where m.company_id = p_company and m.user_id = auth.uid() and m.status = 'active' and m.external_kind is null)
    else exists (select 1 from unnest(p_branches) b where app.member_covers(p_company, auth.uid(), b)) end $$;
create or replace function public.announce(p_company uuid, p_title text, p_body text, p_branches uuid[], p_until date) returns uuid language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid[] := coalesce(p_branches, '{}');
begin
  if not app.has_perm(p_company, 'organisation', 'edit') then raise exception 'you can''t send announcements' using errcode = '42501'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'give the announcement a title'; end if;
  if p_until is null or p_until < app.today(p_company) or p_until > app.today(p_company) + 366 then raise exception 'choose a last day from today to a year ahead'; end if;
  if exists (select 1 from unnest(b) x where not exists (select 1 from branches where id = x and company_id = p_company)) then raise exception 'choose branches of this company'; end if;
  insert into announcements(company_id, title, body, branch_ids, show_until, created_by) values (p_company, trim(p_title), trim(coalesce(p_body, '')), b, p_until, auth.uid()) returning id into a;
  insert into notifications(company_id, user_id, title, body, href) select p_company, m.user_id, trim(p_title), left(trim(coalesce(p_body, '')), 300), '/announcements'
    from memberships m where m.company_id = p_company and m.status = 'active' and m.external_kind is null and m.user_id <> auth.uid() and (b = '{}' or exists (select 1 from unnest(b) x where app.member_covers(p_company, m.user_id, x)));
  return a;
end $$;

-- Tasks that wait for other tasks.
create table public.task_needs (
  company_id uuid not null references public.companies(id) on delete cascade, task_id uuid not null, needs_id uuid not null, created_at timestamptz not null default now(), primary key (task_id, needs_id), check (task_id <> needs_id),
  foreign key (task_id, company_id) references public.tasks(id, company_id) on delete cascade, foreign key (needs_id, company_id) references public.tasks(id, company_id) on delete cascade
);
create index task_needs_needs on public.task_needs(needs_id);
select app.secure_child('task_needs', 'tasks', 'task_id', 'tasks');
drop policy task_needs_ins on public.task_needs;
create policy task_needs_ins on public.task_needs for insert with check (exists (select 1 from public.tasks t where t.id = task_id and t.company_id = task_needs.company_id and app.has_perm(t.company_id, 'tasks', 'edit', null, null, t.branch_id, null, t.assignee_id)) and exists (select 1 from public.tasks n where n.id = needs_id and n.company_id = task_needs.company_id));
create policy task_needs_del on public.task_needs for delete using (exists (select 1 from public.tasks t where t.id = task_id and app.has_perm(t.company_id, 'tasks', 'edit', null, null, t.branch_id, null, t.assignee_id)));
grant select, insert, delete on public.task_needs to authenticated;
create or replace function app.check_task_need() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('task_needs' || new.company_id));   -- two links made at once can't close a loop
  if exists (with recursive up(id) as (select new.needs_id union select n.needs_id from task_needs n join up on n.task_id = up.id) select 1 from up where id = new.task_id) then raise exception 'those tasks would wait for each other'; end if;
  return new;
end $$;
create trigger task_needs_check before insert on public.task_needs for each row execute function app.check_task_need();
create or replace function app.task_needs_done() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'done' and old.status <> 'done' and exists (select 1 from task_needs l join tasks n on n.id = l.needs_id where l.task_id = new.id and n.status not in ('done', 'cancelled')) then raise exception 'this task is waiting for another one to be finished first'; end if;
  return new;
end $$;
create trigger tasks_needs_done before update of status on public.tasks for each row execute function app.task_needs_done();
create or replace function app.task_frees_others() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('done', 'cancelled') and old.status not in ('done', 'cancelled') then
    insert into notifications(company_id, user_id, title, body, href) select t.company_id, t.assignee_id, 'Ready to start: ' || t.title, '', '/tasks/' || t.id from task_needs l join tasks t on t.id = l.task_id join memberships m on m.company_id = t.company_id and m.user_id = t.assignee_id and m.status = 'active'
      where l.needs_id = new.id and t.status not in ('done', 'cancelled') and not exists (select 1 from task_needs o join tasks n on n.id = o.needs_id where o.task_id = t.id and n.status not in ('done', 'cancelled'));
  end if;
  return null;
end $$;
create trigger tasks_free_others after update of status on public.tasks for each row execute function app.task_frees_others();

-- Cover for approvals while someone is away. The deputy must already be allowed to approve; cover lends the step and the limit, never the right to decide the absent person's own request.
create table public.approval_cover (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, from_user uuid not null, to_user uuid not null, from_date date not null, to_date date not null, note text not null default '',
  created_at timestamptz not null default now(), ended_at timestamptz, check (from_user <> to_user), check (to_date >= from_date),
  foreign key (company_id, from_user) references public.memberships(company_id, user_id) on delete cascade, foreign key (company_id, to_user) references public.memberships(company_id, user_id) on delete cascade
);
alter table public.approval_cover enable row level security; grant select on public.approval_cover to authenticated;
create policy approval_cover_sel on public.approval_cover for select using (from_user = auth.uid() or to_user = auth.uid() or app.has_perm(company_id, 'approvals', 'configure'));
create or replace function app.can_approve(p_company uuid, p_user uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id cross join lateral jsonb_array_elements(r.grants) g
    where m.company_id = p_company and m.user_id = p_user and m.status = 'active' and m.external_kind is null and g->>'resource' in ('*', 'approvals') and (g->'actions' = '"*"'::jsonb or g->'actions' ? 'approve')) $$;
revoke all on function app.can_approve(uuid, uuid) from public;
create or replace function public.approval_deputies(p_company uuid) returns table(user_id uuid, name text) language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(nullif(p.display_name, ''), p.email) from memberships m join profiles p on p.id = m.user_id where m.company_id = p_company and app.can_approve(p_company, auth.uid()) and m.user_id <> auth.uid() and app.can_approve(p_company, m.user_id) order by 2 $$;
create or replace function public.cover_approvals(p_company uuid, p_to uuid, p_from date, p_until date, p_note text) returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid; me text;
begin
  if not app.has_perm(p_company, 'approvals', 'approve') and not app.can_approve(p_company, auth.uid()) then raise exception 'you don''t approve requests, so there is nothing to hand over' using errcode = '42501'; end if;
  if p_to = auth.uid() or not app.can_approve(p_company, p_to) then raise exception 'choose someone else who can approve requests'; end if;
  if p_from is null or p_until is null or p_from < app.today(p_company) or p_until < p_from or p_until > p_from + 90 then raise exception 'choose dates from today, up to 90 days long'; end if;
  perform 1 from memberships where company_id = p_company and user_id = auth.uid() for update;
  if exists (select 1 from approval_cover where company_id = p_company and from_user = auth.uid() and ended_at is null and from_date <= p_until and to_date >= p_from) then raise exception 'someone already covers for you on those days'; end if;
  insert into approval_cover(company_id, from_user, to_user, from_date, to_date, note) values (p_company, auth.uid(), p_to, p_from, p_until, left(trim(coalesce(p_note, '')), 500)) returning id into c;
  select coalesce(nullif(display_name, ''), email) into me from profiles where id = auth.uid();
  insert into notifications(company_id, user_id, title, body, href) values (p_company, p_to, 'You cover approvals for ' || me, left(trim(coalesce(p_note, '')), 300), '/approvals/cover');
  return c;
end $$;
create or replace function public.end_cover(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update approval_cover set ended_at = now() where id = p_id and ended_at is null and (from_user = auth.uid() or to_user = auth.uid() or app.has_perm(company_id, 'approvals', 'configure'));
  if not found then raise exception 'you can''t end that cover' using errcode = '42501'; end if;
end $$;
revoke all on function public.approval_deputies(uuid), public.cover_approvals(uuid, uuid, date, date, text), public.end_cover(uuid) from public;
grant execute on function public.approval_deputies(uuid), public.cover_approvals(uuid, uuid, date, date, text), public.end_cover(uuid) to authenticated;
alter table public.approval_decisions add column on_behalf_of uuid;
create or replace function app.check_decision() returns trigger language plpgsql security definer set search_path = public as $$
declare r approval_requests; step_role uuid; lim bigint; own_step boolean; absent uuid;
begin
  new.on_behalf_of := null;   -- worked out here, never taken from the caller
  select * into r from approval_requests where id = new.request_id and company_id = new.company_id for update;
  if r.id is null or r.status <> 'pending' then raise exception 'this request is not waiting for a decision'; end if;
  if new.decided_by is distinct from auth.uid() then raise exception 'decisions are recorded as the signed-in user'; end if;
  if r.requester_id = auth.uid() and not app.sole_member(r.company_id) then raise exception 'you cannot decide your own request'; end if;
  if new.step <> r.current_step then raise exception 'this request is at step %', r.current_step + 1; end if;
  if new.outcome = 'rejected' and length(trim(coalesce(new.reason, ''))) < 3 then raise exception 'give a reason for rejecting'; end if;
  step_role := nullif(r.steps -> r.current_step ->> 'role_id', '')::uuid;
  own_step := step_role is null or app.has_perm(r.company_id, 'approvals', 'configure')
     or exists (select 1 from membership_roles mr join memberships m on m.id = mr.membership_id and m.company_id = mr.company_id where m.user_id = auth.uid() and m.company_id = r.company_id and m.status = 'active' and mr.role_id = step_role);
  select approval_limit_minor into lim from memberships where company_id = r.company_id and user_id = auth.uid();
  if own_step and (r.amount_minor <= 0 or coalesce(r.amount_minor <= lim, false)) then return new; end if;
  -- Otherwise, is the person covering today for someone who could decide this themselves?
  select c.from_user into absent from approval_cover c join memberships m on m.company_id = c.company_id and m.user_id = c.from_user and m.status = 'active'
   where c.company_id = r.company_id and c.to_user = auth.uid() and c.ended_at is null and app.today(r.company_id) between c.from_date and c.to_date and c.from_user <> r.requester_id
     and app.can_approve(r.company_id, c.from_user) and app.member_covers(r.company_id, c.from_user, r.branch_id)
     and (step_role is null or exists (select 1 from membership_roles mr where mr.membership_id = m.id and mr.role_id = step_role)) and (r.amount_minor <= 0 or coalesce(r.amount_minor <= m.approval_limit_minor, false)) order by c.created_at limit 1;
  if absent is not null then new.on_behalf_of := absent; return new; end if;
  if not own_step then raise exception 'you are not an approver for this step'; end if;
  raise exception 'this is above your approval limit';
end $$;

-- Shift handover: what the next shift must know, and who has read it.
create table public.handover_notes (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, body text not null check (length(trim(body)) between 3 and 4000), urgent boolean not null default false,
  author_id uuid not null default auth.uid(), created_at timestamptz not null default now(), unique (id, company_id), foreign key (branch_id, company_id) references public.branches(id, company_id)
);
create index handover_recent on public.handover_notes(branch_id, created_at desc);
create table public.handover_reads (company_id uuid not null references public.companies(id) on delete cascade, note_id uuid not null, user_id uuid not null default auth.uid(), at timestamptz not null default now(), primary key (note_id, user_id), foreign key (note_id, company_id) references public.handover_notes(id, company_id) on delete cascade);
alter table public.handover_notes enable row level security; alter table public.handover_reads enable row level security;
create policy handover_notes_sel on public.handover_notes for select using (app.i_cover(company_id, branch_id));
create policy handover_notes_ins on public.handover_notes for insert with check (author_id = auth.uid() and app.i_cover(company_id, branch_id) and app.company_open(company_id));
create policy handover_reads_sel on public.handover_reads for select using (exists (select 1 from public.handover_notes n where n.id = note_id));
create policy handover_reads_ins on public.handover_reads for insert with check (user_id = auth.uid() and exists (select 1 from public.handover_notes n where n.id = note_id and n.company_id = handover_reads.company_id));
grant select, insert on public.handover_notes, public.handover_reads to authenticated;

-- Opening hours, contacts and monthly sales targets.
create table public.branch_hours (company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, weekday int not null check (weekday between 1 and 7), opens time, closes time, primary key (branch_id, weekday), check ((opens is null) = (closes is null)), foreign key (branch_id, company_id) references public.branches(id, company_id) on delete cascade);
create table public.branch_contacts (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, name text not null check (length(trim(name)) between 2 and 120), job text not null default '', phone text not null default '', email text not null default '', foreign key (branch_id, company_id) references public.branches(id, company_id) on delete cascade);
create table public.branch_targets (company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, month date not null check (extract(day from month) = 1), sales_minor bigint not null check (sales_minor > 0), primary key (branch_id, month), foreign key (branch_id, company_id) references public.branches(id, company_id) on delete cascade);
do $$ declare t text; begin foreach t in array array['branch_hours','branch_contacts','branch_targets'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('create policy %I on public.%I for select using (app.has_perm(company_id, ''branches'', ''view'', null, null, branch_id) or app.support_can_read(company_id))', t || '_sel', t);
  execute format('create policy %I on public.%I for all using (app.has_perm(company_id, ''branches'', ''edit'', null, null, branch_id)) with check (app.has_perm(company_id, ''branches'', ''edit'', null, null, branch_id))', t || '_all', t);
  execute format('grant select, insert, update, delete on public.%I to authenticated', t); end loop; end $$;

-- Company logo and colour.
create table public.company_branding (company_id uuid primary key references public.companies(id) on delete cascade, colour text check (colour ~ '^#[0-9a-f]{6}$'), logo bytea check (octet_length(logo) between 1 and 524288), logo_type text check (logo_type in ('image/png','image/jpeg','image/webp')), updated_at timestamptz not null default now(), check ((logo is null) = (logo_type is null)));
alter table public.company_branding enable row level security; grant select, insert, update on public.company_branding to authenticated;
create policy company_branding_sel on public.company_branding for select using (app.is_member(company_id));
create policy company_branding_ins on public.company_branding for insert with check (app.has_perm(company_id, 'organisation', 'configure'));
create policy company_branding_upd on public.company_branding for update using (app.has_perm(company_id, 'organisation', 'configure')) with check (app.has_perm(company_id, 'organisation', 'configure'));

-- Which notifications a person doesn't want, by area (the first part of the page it links to), and their favourite pages.
create table public.notification_mutes (company_id uuid not null references public.companies(id) on delete cascade, user_id uuid not null default auth.uid(), area text not null, primary key (company_id, user_id, area), foreign key (company_id, user_id) references public.memberships(company_id, user_id) on delete cascade);
create table public.favourites (company_id uuid not null references public.companies(id) on delete cascade, user_id uuid not null default auth.uid(), href text not null check (href ~ '^/[^/\\]' and length(href) <= 300), label text not null check (length(label) between 1 and 120), created_at timestamptz not null default now(), primary key (company_id, user_id, href), foreign key (company_id, user_id) references public.memberships(company_id, user_id) on delete cascade);
alter table public.notification_mutes enable row level security; alter table public.favourites enable row level security;
create policy notification_mutes_own on public.notification_mutes for all using (user_id = auth.uid() and app.is_member(company_id)) with check (user_id = auth.uid() and app.is_member(company_id));
create policy favourites_own on public.favourites for all using (user_id = auth.uid() and app.is_member(company_id)) with check (user_id = auth.uid() and app.is_member(company_id));
grant select, insert, delete on public.notification_mutes, public.favourites to authenticated;
create or replace function app.skip_muted() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from notification_mutes where company_id = new.company_id and user_id = new.user_id and area = split_part(split_part(new.href, '?', 1), '/', 2)) then return null; end if;
  return new;
end $$;
create trigger notifications_muted before insert on public.notifications for each row execute function app.skip_muted();
do $$ declare t text; begin foreach t in array array['approval_cover','branch_contacts','handover_notes'] loop execute format('create trigger audit_%s after insert or update or delete on public.%I for each row execute function app.audit()', t, t); end loop; end $$;
-- The open branches a person works at, for staff who can't open the branch list itself.
create or replace function public.my_branches(p_company uuid) returns table(id uuid, name text, timezone text) language sql stable security definer set search_path = public as $$
  select b.id, b.name, b.timezone from branches b where b.company_id = p_company and b.status <> 'closed' and app.member_covers(p_company, auth.uid(), b.id) order by b.name $$;
revoke all on function public.my_branches(uuid) from public; grant execute on function public.my_branches(uuid) to authenticated;
