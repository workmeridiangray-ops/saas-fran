-- Equipment maintenance, learning paths and training sessions, staff records with joining and leaving lists.

-- ================================================================ equipment
create table public.asset_plans (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, asset_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 200), every_days int not null check (every_days between 1 and 3650), next_due date not null, last_done date, active boolean not null default true,
  created_at timestamptz not null default now(), unique (id, company_id), foreign key (asset_id, company_id) references public.assets(id, company_id) on delete cascade);
create table public.asset_jobs (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, asset_id uuid not null, plan_id uuid,
  kind text not null default 'repair' check (kind in ('repair', 'service')), title text not null check (length(trim(title)) between 2 and 200), details text not null default '',
  status text not null default 'open' check (status in ('open', 'in_progress', 'done', 'cancelled')), contractor text, assignee_id uuid, due_on date, cost_minor bigint check (cost_minor >= 0), outcome text,
  opened_by uuid, opened_at timestamptz not null default now(), finished_at timestamptz, unique (id, company_id),
  foreign key (asset_id, company_id) references public.assets(id, company_id) on delete cascade, foreign key (plan_id, company_id) references public.asset_plans(id, company_id) on delete cascade,
  check ((status in ('done', 'cancelled')) = (finished_at is not null)));
create unique index one_open_job_per_plan on public.asset_jobs (plan_id) where status in ('open', 'in_progress');
create index asset_jobs_open on public.asset_jobs (company_id, status); create index asset_plans_due on public.asset_plans (next_due) where active;
create table public.asset_downtime (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, asset_id uuid not null, from_at timestamptz not null default now(), to_at timestamptz,
  foreign key (asset_id, company_id) references public.assets(id, company_id) on delete cascade, check (to_at is null or to_at >= from_at));
create unique index one_open_downtime on public.asset_downtime (asset_id) where to_at is null;
select app.secure_child('asset_plans', 'assets', 'asset_id', 'assets'); select app.secure_child('asset_jobs', 'assets', 'asset_id', 'assets');
alter table public.asset_downtime enable row level security;   -- written only by the trigger below
create policy asset_downtime_sel on public.asset_downtime for select using (exists (select 1 from public.assets a where a.id = asset_id and a.company_id = asset_downtime.company_id));
grant select, insert, update on public.asset_plans, public.asset_jobs to authenticated; grant select on public.asset_downtime to authenticated;

-- Out of use from the moment it goes under repair until it's back or gone.
create function app.track_downtime() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'under_repair' and (tg_op = 'INSERT' or old.status <> 'under_repair') then insert into asset_downtime(company_id, asset_id) values (new.company_id, new.id) on conflict do nothing;
  elsif tg_op = 'UPDATE' and old.status = 'under_repair' and new.status <> 'under_repair' then update asset_downtime set to_at = now() where asset_id = new.id and to_at is null; end if;
  if new.status = 'disposed' then update asset_plans set active = false where asset_id = new.id; update asset_jobs set status = 'cancelled', finished_at = now(), outcome = 'Equipment disposed of' where asset_id = new.id and status in ('open', 'in_progress'); end if;
  return null;
end $$;
create trigger track_downtime after insert or update of status on public.assets for each row execute function app.track_downtime();
insert into public.asset_downtime(company_id, asset_id) select company_id, id from public.assets where status = 'under_repair';

create function app.guard_asset_job() returns trigger language plpgsql security definer set search_path = public as $$
declare a assets;
begin
  if tg_op = 'UPDATE' and old.status in ('done', 'cancelled') then raise exception 'this job is finished and can''t be changed'; end if;
  select * into a from assets where id = new.asset_id;
  if tg_op = 'INSERT' and a.status = 'disposed' then raise exception 'this equipment has been disposed of'; end if;
  if new.plan_id is not null and not exists (select 1 from asset_plans p where p.id = new.plan_id and p.asset_id = new.asset_id) then raise exception 'that schedule belongs to other equipment'; end if;
  if new.assignee_id is not null and not app.member_covers(new.company_id, new.assignee_id, a.branch_id) then raise exception 'choose someone who works at that branch'; end if;
  if tg_op = 'UPDATE' and new.status in ('done', 'cancelled') then
    new.finished_at := now();
    if new.status = 'done' and length(trim(coalesce(new.outcome, ''))) < 3 then raise exception 'say what was done'; end if;
    -- The next service counts from the day this one was done, so a late one doesn't make the next come early.
    if new.status = 'done' and new.plan_id is not null then update asset_plans p set last_done = app.today(new.company_id), next_due = app.today(new.company_id) + p.every_days where p.id = new.plan_id; end if;
    if new.status = 'cancelled' and new.plan_id is not null then update asset_plans p set next_due = greatest(p.next_due, app.today(new.company_id)) + p.every_days where p.id = new.plan_id; end if;
  end if;
  return new;
end $$;
create trigger guard_asset_job before insert or update on public.asset_jobs for each row execute function app.guard_asset_job();

-- A service job is opened a week before it's due, and the people who look after that branch's equipment are told once.
create function app.run_maintenance(p_now timestamptz default now()) returns int language plpgsql security definer set search_path = public as $$
declare p record; n int := 0;
begin
  for p in select pl.*, a.name asset, a.branch_id, b.name branch from asset_plans pl join assets a on a.id = pl.asset_id join branches b on b.id = a.branch_id join companies c on c.id = pl.company_id
    where pl.active and a.status <> 'disposed' and c.status not in ('closed', 'suspended') and pl.next_due <= (p_now at time zone b.timezone)::date + 7
      and not exists (select 1 from asset_jobs j where j.plan_id = pl.id and j.status in ('open', 'in_progress')) loop
    insert into asset_jobs(company_id, asset_id, plan_id, kind, title, due_on) values (p.company_id, p.asset_id, p.id, 'service', p.title, p.next_due);
    insert into notifications(company_id, user_id, title, body, href)
    select distinct p.company_id, m.user_id, 'Service due: ' || p.asset, p.title || ' · ' || p.branch, '/assets/' || p.asset_id from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id cross join lateral jsonb_array_elements(r.grants) g
     where m.company_id = p.company_id and g->>'resource' in ('*', 'assets') and (g->'actions' = '"*"'::jsonb or g->'actions' ? 'edit') and app.member_covers(p.company_id, m.user_id, p.branch_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ================================================================ training
create table public.learning_paths (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, title text not null check (length(trim(title)) between 3 and 200),
  description text not null default '', status text not null default 'active' check (status in ('active', 'archived')), created_at timestamptz not null default now(), unique (id, company_id));
create table public.path_courses (path_id uuid not null, course_id uuid not null, company_id uuid not null references public.companies(id) on delete cascade, position int not null, primary key (path_id, course_id), unique (path_id, position),
  foreign key (path_id, company_id) references public.learning_paths(id, company_id) on delete cascade, foreign key (course_id, company_id) references public.courses(id, company_id) on delete cascade);
create table public.path_people (path_id uuid not null, user_id uuid not null, company_id uuid not null references public.companies(id) on delete cascade, assigned_by uuid, assigned_at timestamptz not null default now(), finished_at timestamptz,
  primary key (path_id, user_id), foreign key (path_id, company_id) references public.learning_paths(id, company_id) on delete cascade);
alter table public.learning_paths enable row level security; alter table public.path_courses enable row level security; alter table public.path_people enable row level security;
create policy learning_paths_sel on public.learning_paths for select using (app.can_anywhere(company_id, 'training', 'view') or app.support_can_read(company_id));
create policy learning_paths_ins on public.learning_paths for insert with check (app.has_perm(company_id, 'training', 'create'));
create policy learning_paths_upd on public.learning_paths for update using (app.has_perm(company_id, 'training', 'edit')) with check (app.has_perm(company_id, 'training', 'edit'));
create policy path_courses_sel on public.path_courses for select using (exists (select 1 from public.learning_paths p where p.id = path_id));
create policy path_courses_ins on public.path_courses for insert with check (app.has_perm(company_id, 'training', 'create'));
create policy path_people_sel on public.path_people for select using (user_id = auth.uid() or app.has_perm_over(company_id, 'training', 'assign', user_id));
grant select, insert, update on public.learning_paths to authenticated; grant select, insert on public.path_courses to authenticated; grant select on public.path_people to authenticated;

-- Gives the person the first course on the path they haven't passed; marks the path finished when there is none.
create function app.next_on_path(p_path uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select pc.course_id, pc.company_id, co.title into c from path_courses pc join courses co on co.id = pc.course_id left join enrolments e on e.course_id = pc.course_id and e.user_id = p_user
   where pc.path_id = p_path and co.status = 'active' and not coalesce(e.status = 'passed' and (e.expires_at is null or e.expires_at > now()), false) order by pc.position limit 1;
  if c.course_id is null then
    update path_people set finished_at = now() where path_id = p_path and user_id = p_user and finished_at is null;
    if found then insert into notifications(company_id, user_id, title, body, href) select company_id, p_user, 'Learning path finished: ' || title, '', '/training' from learning_paths where id = p_path; end if;
    return;
  end if;
  insert into enrolments(company_id, course_id, user_id) values (c.company_id, c.course_id, p_user) on conflict (course_id, user_id) do update set status = 'assigned', attempts = 0, score = null, completed_at = null, expires_at = null where enrolments.status = 'passed';
  if found then insert into notifications(company_id, user_id, title, body, href) values (c.company_id, p_user, 'Training assigned', c.title, '/training/' || c.course_id); end if;
end $$;
create function public.assign_path(p_path uuid, p_users uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare p learning_paths; u uuid; n int := 0;
begin
  select * into p from learning_paths where id = p_path and status = 'active';
  if p.id is null or not app.can_anywhere(p.company_id, 'training', 'assign') then raise exception 'you can''t assign this path' using errcode = '42501'; end if;
  if not exists (select 1 from path_courses where path_id = p_path) then raise exception 'add a course to this path first'; end if;
  foreach u in array p_users loop
    if not exists (select 1 from memberships where company_id = p.company_id and user_id = u and status = 'active') or not app.has_perm_over(p.company_id, 'training', 'assign', u) then raise exception 'choose people you look after' using errcode = '42501'; end if;
    insert into path_people(path_id, user_id, company_id, assigned_by) values (p_path, u, p.company_id, auth.uid()) on conflict (path_id, user_id) do update set finished_at = null, assigned_by = excluded.assigned_by, assigned_at = now();
    perform app.next_on_path(p_path, u); n := n + 1;
  end loop;
  return n;
end $$;
create function app.advance_paths() returns trigger language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in select pp.path_id from path_people pp join path_courses pc on pc.path_id = pp.path_id and pc.course_id = new.course_id where pp.user_id = new.user_id and pp.finished_at is null loop perform app.next_on_path(x.path_id, new.user_id); end loop;
  return null;
end $$;
create trigger advance_paths after insert or update of status on public.enrolments for each row when (new.status = 'passed') execute function app.advance_paths();

create table public.training_sessions (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, course_id uuid, branch_id uuid, title text not null check (length(trim(title)) between 3 and 200),
  starts_at timestamptz not null, minutes int not null default 60 check (minutes between 5 and 1440), place text not null default '', trainer text not null default '', completes boolean not null default false,
  status text not null default 'planned' check (status in ('planned', 'held', 'cancelled')), created_by uuid not null, created_at timestamptz not null default now(), unique (id, company_id),
  foreign key (course_id, company_id) references public.courses(id, company_id), foreign key (branch_id, company_id) references public.branches(id, company_id) on delete cascade, check (not completes or course_id is not null));
create table public.session_people (session_id uuid not null, user_id uuid not null, company_id uuid not null references public.companies(id) on delete cascade, status text not null default 'invited' check (status in ('invited', 'attended', 'absent')), marked_by uuid, marked_at timestamptz,
  primary key (session_id, user_id), foreign key (session_id, company_id) references public.training_sessions(id, company_id) on delete cascade);
create function app.in_session(p_session uuid) returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from session_people where session_id = p_session and user_id = auth.uid()) $$;
alter table public.training_sessions enable row level security; alter table public.session_people enable row level security;
create policy training_sessions_sel on public.training_sessions for select using (app.has_perm(company_id, 'training', 'assign', null, null, branch_id) or (app.is_member(company_id) and app.in_session(id)) or app.support_can_read(company_id));
create policy session_people_sel on public.session_people for select using (user_id = auth.uid() or app.has_perm_over(company_id, 'training', 'assign', user_id));
grant select on public.training_sessions, public.session_people to authenticated; grant execute on function app.in_session(uuid) to authenticated;

create function public.plan_session(p_company uuid, p_course uuid, p_branch uuid, p_title text, p_starts timestamptz, p_minutes int, p_place text, p_trainer text, p_completes boolean, p_users uuid[]) returns uuid language plpgsql security definer set search_path = public as $$
declare s uuid; u uuid;
begin
  if not app.has_perm(p_company, 'training', 'assign', null, null, p_branch) then raise exception 'you can''t plan training there' using errcode = '42501'; end if;
  if coalesce(cardinality(p_users), 0) = 0 then raise exception 'choose who should come'; end if;
  insert into training_sessions(company_id, course_id, branch_id, title, starts_at, minutes, place, trainer, completes, created_by) values (p_company, p_course, p_branch, trim(p_title), p_starts, p_minutes, left(coalesce(p_place, ''), 200), left(coalesce(p_trainer, ''), 200), coalesce(p_completes, false), auth.uid()) returning id into s;
  foreach u in array p_users loop
    if not exists (select 1 from memberships where company_id = p_company and user_id = u and status = 'active') or not app.has_perm_over(p_company, 'training', 'assign', u) then raise exception 'choose people you look after' using errcode = '42501'; end if;
    insert into session_people(session_id, user_id, company_id) values (s, u, p_company) on conflict do nothing;
    if u <> auth.uid() then insert into notifications(company_id, user_id, title, body, href) values (p_company, u, 'Training session: ' || left(trim(p_title), 150), '', '/training/sessions/' || s); end if;
  end loop;
  return s;
end $$;
create function public.mark_attendance(p_session uuid, p_came uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare s training_sessions; days int; n int;
begin
  select * into s from training_sessions where id = p_session for update;
  if s.id is null or not app.has_perm(s.company_id, 'training', 'assign', null, null, s.branch_id) then raise exception 'you can''t record attendance here' using errcode = '42501'; end if;
  if s.status = 'cancelled' then raise exception 'this session was cancelled'; end if;
  if s.starts_at > now() then raise exception 'record attendance once the session has started'; end if;
  if s.status = 'held' and s.completes and exists (select 1 from session_people where session_id = s.id and status = 'attended' and not user_id = any (coalesce(p_came, '{}'))) then raise exception 'someone marked as attending has already completed the course'; end if;
  update session_people set status = case when user_id = any (coalesce(p_came, '{}')) then 'attended' else 'absent' end, marked_by = auth.uid(), marked_at = now() where session_id = s.id;
  select count(*) into n from session_people where session_id = s.id and status = 'attended';
  if s.completes then
    select validity_days into days from courses where id = s.course_id;
    insert into enrolments(company_id, course_id, user_id, status, attempts, completed_at, expires_at)
    select s.company_id, s.course_id, sp.user_id, 'passed', 0, s.starts_at, s.starts_at + make_interval(days => days) from session_people sp where sp.session_id = s.id and sp.status = 'attended'
    on conflict (course_id, user_id) do update set status = 'passed', completed_at = excluded.completed_at, expires_at = excluded.expires_at, score = null where enrolments.status <> 'passed' or enrolments.completed_at < excluded.completed_at;
  end if;
  update training_sessions set status = 'held' where id = s.id; return n;
end $$;
create function public.cancel_session(p_session uuid) returns void language plpgsql security definer set search_path = public as $$
declare s training_sessions;
begin
  select * into s from training_sessions where id = p_session for update;
  if s.id is null or not app.has_perm(s.company_id, 'training', 'assign', null, null, s.branch_id) then raise exception 'you can''t cancel this session' using errcode = '42501'; end if;
  if s.status <> 'planned' then raise exception 'only a planned session can be cancelled'; end if;
  update training_sessions set status = 'cancelled' where id = s.id;
  insert into notifications(company_id, user_id, title, body, href) select s.company_id, user_id, 'Training session cancelled: ' || left(s.title, 150), '', '/training/sessions/' || s.id from session_people where session_id = s.id and user_id <> auth.uid();
end $$;

-- ================================================================ staff records
-- Three tables because three groups may read them: the job (managers), contacts (managers who look after them), private details (HR).
create table public.staff_profiles (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, user_id uuid not null, job_title text not null default '', employment text not null default 'full_time' check (employment in ('full_time', 'part_time', 'temporary', 'contractor')),
  started_on date, ends_on date, unique (company_id, user_id), check (ends_on is null or started_on is null or ends_on >= started_on));
create table public.staff_contacts (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, user_id uuid not null, phone text not null default '', emergency_name text not null default '', emergency_phone text not null default '', emergency_relation text not null default '', unique (company_id, user_id));
create table public.staff_private (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, user_id uuid not null, address text not null default '', born_on date, unique (company_id, user_id));
alter table public.staff_profiles enable row level security; alter table public.staff_contacts enable row level security; alter table public.staff_private enable row level security;
create policy staff_profiles_sel on public.staff_profiles for select using ((user_id = auth.uid() and app.is_member(company_id)) or app.has_perm_over(company_id, 'people', 'view', user_id));
create policy staff_profiles_upd on public.staff_profiles for update using (app.has_perm_over(company_id, 'people', 'edit', user_id)) with check (app.has_perm_over(company_id, 'people', 'edit', user_id));
create policy staff_contacts_sel on public.staff_contacts for select using ((user_id = auth.uid() and app.is_member(company_id)) or app.has_perm_over(company_id, 'people', 'edit', user_id));
create policy staff_contacts_upd on public.staff_contacts for update using ((user_id = auth.uid() and app.is_member(company_id)) or app.has_perm_over(company_id, 'people', 'edit', user_id)) with check ((user_id = auth.uid() and app.is_member(company_id)) or app.has_perm_over(company_id, 'people', 'edit', user_id));
create policy staff_private_sel on public.staff_private for select using ((user_id = auth.uid() and app.is_member(company_id)) or app.has_perm_over(company_id, 'people', 'sensitive', user_id));
create policy staff_private_upd on public.staff_private for update using ((user_id = auth.uid() and app.is_member(company_id)) or app.has_perm_over(company_id, 'people', 'sensitive', user_id)) with check ((user_id = auth.uid() and app.is_member(company_id)) or app.has_perm_over(company_id, 'people', 'sensitive', user_id));
grant select, update on public.staff_profiles, public.staff_contacts, public.staff_private to authenticated;
-- Every member who isn't from outside gets empty records, so nothing ever has to create them on the way.
create function app.open_staff_record() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.external_kind is null and new.user_id is not null then
    insert into staff_profiles(company_id, user_id) values (new.company_id, new.user_id) on conflict do nothing; insert into staff_contacts(company_id, user_id) values (new.company_id, new.user_id) on conflict do nothing; insert into staff_private(company_id, user_id) values (new.company_id, new.user_id) on conflict do nothing;
  end if; return null;
end $$;
create trigger open_staff_record after insert or update of user_id, external_kind on public.memberships for each row execute function app.open_staff_record();
insert into public.staff_profiles(company_id, user_id) select company_id, user_id from public.memberships where external_kind is null and user_id is not null on conflict do nothing;
insert into public.staff_contacts(company_id, user_id) select company_id, user_id from public.memberships where external_kind is null and user_id is not null on conflict do nothing;
insert into public.staff_private(company_id, user_id) select company_id, user_id from public.memberships where external_kind is null and user_id is not null on conflict do nothing;

-- Joining and leaving: a list the company edits, copied onto each person so later edits don't rewrite what was done.
create table public.staff_lists (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, kind text not null check (kind in ('joining', 'leaving')), name text not null, items jsonb not null default '[]', unique (company_id, kind));
create table public.staff_steps (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, user_id uuid not null, kind text not null check (kind in ('joining', 'leaving')), position int not null, title text not null, done_at timestamptz, done_by uuid, unique (company_id, user_id, kind, position));
alter table public.staff_lists enable row level security; alter table public.staff_steps enable row level security;
create policy staff_lists_sel on public.staff_lists for select using (app.can_anywhere(company_id, 'people', 'view'));
create policy staff_lists_upd on public.staff_lists for update using (app.has_perm(company_id, 'people', 'edit')) with check (app.has_perm(company_id, 'people', 'edit'));
create policy staff_steps_sel on public.staff_steps for select using ((user_id = auth.uid() and app.is_member(company_id)) or app.has_perm_over(company_id, 'people', 'edit', user_id));
grant select, update on public.staff_lists to authenticated; grant select on public.staff_steps to authenticated;
create function app.default_staff_lists() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into staff_lists(company_id, kind, name, items) values
    (new.id, 'joining', 'Joining checklist', '[{"id":"j1","text":"Contract signed and filed"},{"id":"j2","text":"Identity and right to work checked"},{"id":"j3","text":"Emergency contact recorded"},{"id":"j4","text":"Uniform and keys handed over"},{"id":"j5","text":"Required training assigned"},{"id":"j6","text":"Shown around and introduced to the team"}]'),
    (new.id, 'leaving', 'Leaving checklist', '[{"id":"l1","text":"Leaving letter received and filed"},{"id":"l2","text":"Keys, uniform and equipment returned"},{"id":"l3","text":"Open work handed to someone else"},{"id":"l4","text":"Final pay agreed"},{"id":"l5","text":"Access to this workspace suspended"}]') on conflict do nothing;
  return null;
end $$;
create trigger default_staff_lists after insert on public.companies for each row execute function app.default_staff_lists();
insert into public.staff_lists(company_id, kind, name, items) select c.id, x.kind, x.name, x.items from public.companies c cross join (values
  ('joining', 'Joining checklist', '[{"id":"j1","text":"Contract signed and filed"},{"id":"j2","text":"Identity and right to work checked"},{"id":"j3","text":"Emergency contact recorded"},{"id":"j4","text":"Uniform and keys handed over"},{"id":"j5","text":"Required training assigned"},{"id":"j6","text":"Shown around and introduced to the team"}]'::jsonb),
  ('leaving', 'Leaving checklist', '[{"id":"l1","text":"Leaving letter received and filed"},{"id":"l2","text":"Keys, uniform and equipment returned"},{"id":"l3","text":"Open work handed to someone else"},{"id":"l4","text":"Final pay agreed"},{"id":"l5","text":"Access to this workspace suspended"}]'::jsonb)) x(kind, name, items) on conflict do nothing;

create function public.start_staff_list(p_company uuid, p_user uuid, p_kind text) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_user = auth.uid() and not app.sole_member(p_company) then raise exception 'someone else has to do this for you'; end if;
  if not app.has_perm_over(p_company, 'people', 'edit', p_user) or not exists (select 1 from staff_profiles where company_id = p_company and user_id = p_user) then raise exception 'you don''t look after this person' using errcode = '42501'; end if;
  if exists (select 1 from staff_steps where company_id = p_company and user_id = p_user and kind = p_kind and done_at is null) then raise exception 'this list has already been started'; end if;
  delete from staff_steps where company_id = p_company and user_id = p_user and kind = p_kind;   -- someone who comes back starts again
  insert into staff_steps(company_id, user_id, kind, position, title) select p_company, p_user, p_kind, i.ord, i.item->>'text' from staff_lists l cross join lateral jsonb_array_elements(l.items) with ordinality i(item, ord) where l.company_id = p_company and l.kind = p_kind;
  get diagnostics n = row_count; if n = 0 then raise exception 'this list is empty; add its steps first'; end if; return n;
end $$;
create function public.tick_staff_step(p_step uuid, p_done boolean) returns void language plpgsql security definer set search_path = public as $$
declare s staff_steps;
begin
  select * into s from staff_steps where id = p_step for update;
  if s.id is null or not app.has_perm_over(s.company_id, 'people', 'edit', s.user_id) or (s.user_id = auth.uid() and not app.sole_member(s.company_id)) then raise exception 'you don''t look after this person' using errcode = '42501'; end if;
  update staff_steps set done_at = case when p_done then now() end, done_by = case when p_done then auth.uid() end where id = p_step;
end $$;

-- The staff list: yourself, and the people you look after.
create function public.staff_directory(p_company uuid) returns table (user_id uuid, name text, email text, status text, branches text, roles text, job_title text, employment text, started_on date, ends_on date, steps_left int)
language sql stable security definer set search_path = public, app as $$
  select m.user_id, coalesce(nullif(p.display_name, ''), p.email), p.email, m.status, (select string_agg(b.name, ', ' order by b.name) from branches b where b.id = any (m.branch_ids)), (select string_agg(r.name, ', ' order by r.name) from membership_roles mr join roles r on r.id = mr.role_id where mr.membership_id = m.id),
    s.job_title, s.employment, s.started_on, s.ends_on, (select count(*)::int from staff_steps t where t.company_id = m.company_id and t.user_id = m.user_id and t.done_at is null)
  from memberships m join profiles p on p.id = m.user_id join staff_profiles s on s.company_id = m.company_id and s.user_id = m.user_id
  where m.company_id = p_company and m.external_kind is null and app.is_member(p_company) and (m.user_id = auth.uid() or app.has_perm_over(p_company, 'people', 'view', m.user_id)) order by m.status, 2 $$;

-- ================================================================ who may call what, files and the audit log
do $$ declare f text; begin foreach f in array array['public.assign_path(uuid,uuid[])','public.plan_session(uuid,uuid,uuid,text,timestamptz,int,text,text,boolean,uuid[])','public.mark_attendance(uuid,uuid[])','public.cancel_session(uuid)','public.start_staff_list(uuid,uuid,text)','public.tick_staff_step(uuid,boolean)','public.staff_directory(uuid)'] loop
  execute format('revoke all on function %s from public', f); execute format('grant execute on function %s to authenticated', f); end loop;
  foreach f in array array['app.run_maintenance(timestamptz)','app.next_on_path(uuid,uuid)','app.advance_paths()','app.track_downtime()','app.guard_asset_job()','app.open_staff_record()','app.default_staff_lists()'] loop execute format('revoke all on function %s from public', f); end loop; end $$;
create or replace function app.attachable() returns text[] language sql immutable as $$ select array['tasks','approval_requests','findings','corrective_actions','tickets','goods_receipts','requisitions','projects','project_items','applicants','agreements','supplier_invoices','quotes','quote_requests','campaigns','campaign_branches','jobs','assets','staff_private'] $$;
do $$ declare t text; begin foreach t in array array['asset_plans','asset_jobs','learning_paths','path_people','training_sessions','session_people','staff_profiles','staff_contacts','staff_private','staff_lists','staff_steps'] loop
  execute format('create trigger audit_%s after insert or update or delete on public.%I for each row execute function app.audit()', t, t); end loop; end $$;
