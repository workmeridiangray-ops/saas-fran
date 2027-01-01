-- Repeating tasks. A schedule holds what to do and when; the scheduler writes an ordinary task on the day, where the branch is.
create table public.task_schedules (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid,
  title text not null check (length(trim(title)) between 2 and 200), description text not null default '', assignee_id uuid, created_by uuid not null,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')), requires_evidence boolean not null default false,
  every text not null check (every in ('day','weekday','week','month')), due_time time not null default '17:00', start_on date not null, next_on date not null, active boolean not null default true,
  created_at timestamptz not null default now(), unique (id, company_id),
  foreign key (branch_id, company_id) references public.branches(id, company_id), foreign key (company_id, assignee_id) references public.memberships(company_id, user_id)
);
create index task_schedules_due on public.task_schedules(next_on) where active;
select app.secure('task_schedules', 'tasks', 'branch_id');
grant select, insert, update on public.task_schedules to authenticated;
alter table public.tasks add column schedule_id uuid, add column schedule_day date, add foreign key (schedule_id, company_id) references public.task_schedules(id, company_id);
create unique index tasks_once_per_day on public.tasks(schedule_id, schedule_day) where schedule_id is not null;   -- two schedulers at once still make one task

-- The first day after p_after. A monthly task that starts on the 31st falls on the last day of shorter months, then goes back to the 31st.
create or replace function app.next_repeat(p_every text, p_start date, p_after date) returns date language sql immutable as $$
  select case p_every when 'day' then p_after + 1
    when 'weekday' then p_after + case extract(isodow from p_after)::int when 5 then 3 when 6 then 2 else 1 end
    when 'week' then p_after + 7 - (((p_after - p_start) % 7 + 7) % 7)
    else (select min(d) from (select (p_start + make_interval(months => n))::date d from generate_series(greatest(0, (extract(year from age(p_after, p_start)) * 12 + extract(month from age(p_after, p_start)))::int - 1), greatest(0, (extract(year from age(p_after, p_start)) * 12 + extract(month from age(p_after, p_start)))::int + 2)) n) x where d > p_after) end $$;

create or replace function app.run_task_schedules(p_now timestamptz default now()) returns int language plpgsql security definer set search_path = public as $$
declare s record; tz text; today date; who uuid; task uuid; n int := 0;
begin
  for s in select x.*, c.timezone ctz from task_schedules x join companies c on c.id = x.company_id
    where x.active and c.status in ('trial','active','past_due') and x.next_on <= (p_now at time zone 'UTC')::date + 1 order by x.next_on for update of x skip locked loop
    begin   -- one schedule that can't run must not stop the others
    task := null; who := null; tz := s.ctz;
    if s.branch_id is not null then
      select b.timezone into tz from branches b where b.id = s.branch_id and b.status <> 'closed';
      if not found then update task_schedules set active = false where id = s.id; continue; end if;
    end if;
    today := (p_now at time zone tz)::date; if s.next_on > today then continue; end if;
    select m.user_id into who from memberships m where m.company_id = s.company_id and m.user_id = s.assignee_id and m.status = 'active';
    -- After an outage only the latest day is written: a pile of identical late tasks helps nobody.
    while app.next_repeat(s.every, s.start_on, s.next_on) <= today loop s.next_on := app.next_repeat(s.every, s.start_on, s.next_on); end loop;
    insert into tasks(company_id, branch_id, title, description, assignee_id, created_by, priority, due_at, requires_evidence, schedule_id, schedule_day)
      values (s.company_id, s.branch_id, s.title, s.description, who, s.created_by, s.priority, (s.next_on + s.due_time) at time zone tz, s.requires_evidence, s.id, s.next_on) on conflict do nothing returning id into task;
    update task_schedules set next_on = app.next_repeat(s.every, s.start_on, s.next_on) where id = s.id;
    if task is not null then
      insert into notifications(company_id, user_id, title, body, href) select s.company_id, m.user_id, 'New task: ' || s.title, case when who is null and s.assignee_id is not null then 'The person it was assigned to has left. Assign it to someone else.' else '' end, '/tasks/' || task
        from memberships m where m.company_id = s.company_id and m.user_id = coalesce(who, case when s.assignee_id is not null then s.created_by end) and m.status = 'active';
      n := n + 1;
    end if;
    exception when others then raise warning 'repeating task % was not written: %', s.id, sqlerrm; end;
  end loop;
  return n;
end $$;
revoke all on function app.run_task_schedules(timestamptz) from public;

-- Announcements: one message to the whole company or to the people of chosen branches. Outside people never see them.
create table public.announcements (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, title text not null check (length(trim(title)) between 3 and 160),
  body text not null default '' check (length(body) <= 4000), branch_ids uuid[] not null default '{}', show_until date not null, created_by uuid not null, created_at timestamptz not null default now(), withdrawn_at timestamptz
);
create index announcements_live on public.announcements(company_id, show_until desc);
alter table public.announcements enable row level security; grant select on public.announcements to authenticated;
-- Someone limited to branches sees messages for those branches; someone with the whole company sees all.
create or replace function app.sees_announcement(p_company uuid, p_branches uuid[]) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.company_id = p_company and m.user_id = auth.uid() and m.status = 'active' and m.external_kind is null
    and (p_branches = '{}' or exists (select 1 from branches b where b.company_id = p_company and b.id = any (p_branches)
      and (m.branch_ids = '{}' or b.id = any (m.branch_ids)) and (m.brand_ids = '{}' or b.brand_id = any (m.brand_ids)) and (m.region_ids = '{}' or b.region_id = any (m.region_ids))))) $$;
revoke all on function app.sees_announcement(uuid, uuid[]) from public; grant execute on function app.sees_announcement(uuid, uuid[]) to authenticated;
create policy announcements_sel on public.announcements for select using (app.sees_announcement(company_id, branch_ids));

create or replace function public.announce(p_company uuid, p_title text, p_body text, p_branches uuid[], p_until date) returns uuid language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid[] := coalesce(p_branches, '{}');
begin
  if not app.has_perm(p_company, 'organisation', 'edit') then raise exception 'you can''t send announcements' using errcode = '42501'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'give the announcement a title'; end if;
  if p_until is null or p_until < app.today(p_company) or p_until > app.today(p_company) + 366 then raise exception 'choose a last day from today to a year ahead'; end if;
  if exists (select 1 from unnest(b) x where not exists (select 1 from branches where id = x and company_id = p_company)) then raise exception 'choose branches of this company'; end if;
  insert into announcements(company_id, title, body, branch_ids, show_until, created_by) values (p_company, trim(p_title), trim(coalesce(p_body, '')), b, p_until, auth.uid()) returning id into a;
  insert into notifications(company_id, user_id, title, body, href) select p_company, m.user_id, trim(p_title), left(trim(coalesce(p_body, '')), 300), '/announcements'
    from memberships m where m.company_id = p_company and m.status = 'active' and m.external_kind is null and m.user_id <> auth.uid()
      and (b = '{}' or exists (select 1 from branches x where x.id = any (b) and (m.branch_ids = '{}' or x.id = any (m.branch_ids)) and (m.brand_ids = '{}' or x.brand_id = any (m.brand_ids)) and (m.region_ids = '{}' or x.region_id = any (m.region_ids))));
  return a;
end $$;
create or replace function public.withdraw_announcement(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update announcements set withdrawn_at = now() where id = p_id and withdrawn_at is null and app.has_perm(company_id, 'organisation', 'edit');
  if not found then raise exception 'you can''t withdraw that' using errcode = '42501'; end if;
end $$;
revoke all on function public.announce(uuid, text, text, uuid[], date), public.withdraw_announcement(uuid) from public;
grant execute on function public.announce(uuid, text, text, uuid[], date), public.withdraw_announcement(uuid) to authenticated;
do $$ begin
  create trigger task_schedules_audit after insert or update or delete on public.task_schedules for each row execute function app.audit();
  create trigger announcements_audit after insert or update or delete on public.announcements for each row execute function app.audit();
end $$;
