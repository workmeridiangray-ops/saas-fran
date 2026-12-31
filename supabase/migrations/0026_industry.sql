-- Industry tools: food safety, print and service jobs, printers, returns, product notices, teaching batches.
create table public.temp_points (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null,
  name text not null check (length(trim(name)) between 2 and 80), min_c numeric(5,1), max_c numeric(5,1), per_day int not null default 2 check (per_day between 1 and 12), active boolean not null default true, created_at timestamptz not null default now(),
  unique (id, company_id), foreign key (branch_id, company_id) references public.branches(id, company_id), check (min_c is not null or max_c is not null), check (min_c is null or max_c is null or min_c < max_c)
);
create table public.temp_readings (
  id bigint generated always as identity primary key, company_id uuid not null, branch_id uuid not null, point_id uuid not null, celsius numeric(5,1) not null check (celsius between -60 and 300),
  ok boolean not null, action_note text, taken_by uuid not null, taken_at timestamptz not null default now(), foreign key (point_id, company_id) references public.temp_points(id, company_id), check (ok or length(trim(coalesce(action_note, ''))) >= 3)
);
create index temp_readings_point on public.temp_readings(point_id, taken_at desc);
create table public.cleaning_tasks (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, name text not null check (length(trim(name)) between 2 and 120), method text not null default '' check (length(method) <= 500),
  every_days int not null check (every_days between 1 and 365), active boolean not null default true, created_at timestamptz not null default now(), unique (id, company_id), foreign key (branch_id, company_id) references public.branches(id, company_id)
);
create table public.cleaning_log (id bigint generated always as identity primary key, company_id uuid not null, branch_id uuid not null, task_id uuid not null, note text not null default '' check (length(note) <= 500), done_by uuid not null, done_at timestamptz not null default now(), foreign key (task_id, company_id) references public.cleaning_tasks(id, company_id));
create index cleaning_log_task on public.cleaning_log(task_id, done_at desc);

create table public.jobs (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, kind text not null check (kind in ('print','service')), number text not null,
  customer text not null check (length(trim(customer)) between 2 and 120), contact text not null default '' check (length(contact) <= 200), address text not null default '' check (length(address) <= 400),
  title text not null check (length(trim(title)) between 3 and 200), spec jsonb not null default '{}' check (jsonb_typeof(spec) = 'object' and pg_column_size(spec) < 4000), due_at timestamptz, price_minor bigint check (price_minor >= 0), assignee_id uuid,
  stage text not null, artwork text not null default 'none' check (artwork in ('none','waiting','approved','rejected')), artwork_note text,
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'), steps_done text[] not null default '{}', outcome_note text, handed_to text,
  parent_id uuid, reason text, warranty_months int check (warranty_months between 0 and 120), warranty_until date, finished_at timestamptz, created_by uuid not null, created_at timestamptz not null default now(),
  unique (id, company_id), unique (company_id, number), foreign key (branch_id, company_id) references public.branches(id, company_id), foreign key (company_id, assignee_id) references public.memberships(company_id, user_id), foreign key (parent_id, company_id) references public.jobs(id, company_id),
  check ((parent_id is null) = (reason is null)), check (stage in ('queued','printing','finishing','ready','collected','scheduled','on_site','done','cancelled'))
);
create index jobs_list on public.jobs(company_id, kind, created_at desc);
create table public.printers (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, name text not null check (length(trim(name)) between 2 and 80), model text not null default '',
  status text not null default 'unknown' check (status in ('unknown','ok','warning','down')), message text not null default '' check (length(message) <= 300), toner_pct int check (toner_pct between 0 and 100), paper_pct int check (paper_pct between 0 and 100), pages bigint check (pages >= 0), last_seen_at timestamptz, created_at timestamptz not null default now(),
  unique (id, company_id), unique (branch_id, name), foreign key (branch_id, company_id) references public.branches(id, company_id)
);
create table public.returns (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, item_id uuid, description text not null check (length(trim(description)) between 2 and 200), receipt_ref text not null default '',
  qty numeric(12,3) not null check (qty > 0), value_minor bigint not null check (value_minor >= 0), reason text not null check (reason in ('faulty','wrong_item','changed_mind','damaged_in_transit','recall','other')), outcome text not null check (outcome in ('refund','exchange','credit','refused')), restocked boolean not null default false, note text not null default '',
  created_by uuid not null, created_at timestamptz not null default now(), unique (id, company_id), foreign key (branch_id, company_id) references public.branches(id, company_id), foreign key (item_id, company_id) references public.catalog_items(id, company_id),
  check (not restocked or (item_id is not null and outcome <> 'refused' and reason not in ('faulty','recall','damaged_in_transit')))        -- nothing faulty or recalled goes back on the shelf
);
create table public.product_notices (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, title text not null check (length(trim(title)) between 3 and 200), details text not null default '' check (length(details) <= 4000), kind text not null check (kind in ('recall','compliance','price')), due_on date not null, closed boolean not null default false, created_by uuid not null, created_at timestamptz not null default now(), unique (id, company_id)
);
create table public.notice_answers (
  company_id uuid not null, notice_id uuid not null, branch_id uuid not null, qty_removed numeric(12,3) check (qty_removed >= 0), note text not null default '', done_by uuid not null, done_at timestamptz not null default now(), primary key (notice_id, branch_id),
  foreign key (notice_id, company_id) references public.product_notices(id, company_id) on delete cascade, foreign key (branch_id, company_id) references public.branches(id, company_id)
);
create table public.qualifications (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, user_id uuid not null, subject text not null check (length(trim(subject)) between 2 and 80), awarded_by text not null default '', expires_on date, created_at timestamptz not null default now(),
  unique (id, company_id), foreign key (company_id, user_id) references public.memberships(company_id, user_id)
);
create unique index qualifications_one on public.qualifications(company_id, user_id, lower(subject));
create table public.batches (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, name text not null check (length(trim(name)) between 2 and 120), subject text not null check (length(trim(subject)) between 2 and 80), trainer_id uuid not null,
  starts_on date not null, ends_on date not null, capacity int not null check (capacity between 1 and 1000), enrolled int not null default 0 check (enrolled >= 0), sessions int not null default 0 check (sessions >= 0), attendance_pct numeric(5,2) check (attendance_pct between 0 and 100), completed int check (completed >= 0), passed int check (passed >= 0), note text not null default '', closed boolean not null default false, created_at timestamptz not null default now(),
  unique (id, company_id), foreign key (branch_id, company_id) references public.branches(id, company_id), foreign key (company_id, trainer_id) references public.memberships(company_id, user_id),
  check (ends_on >= starts_on), check (enrolled <= capacity), check (completed is null or completed <= enrolled), check (passed is null or passed <= coalesce(completed, 0)), check (not closed or (completed is not null and passed is not null and attendance_pct is not null))
);
do $$ declare t text; begin
  foreach t in array array['temp_points','temp_readings','cleaning_tasks','cleaning_log','jobs','printers','returns','batches','notice_answers'] loop perform app.secure(t, 'industry', 'branch_id'); end loop;
  perform app.secure('qualifications', 'industry');
  foreach t in array array['temp_points','cleaning_tasks','jobs','printers','returns','batches','product_notices','qualifications'] loop execute format('grant select, insert, update on public.%I to authenticated', t); execute format('create trigger audit_%s after insert or update or delete on public.%I for each row execute function app.audit()', t, t); end loop;
end $$;
create policy jobs_mine on public.jobs for update using (assignee_id = auth.uid() and app.has_perm(company_id, 'industry', 'view', null, null, branch_id)) with check (assignee_id = auth.uid());
alter table public.api_keys drop constraint api_keys_scopes_check; alter table public.api_keys add constraint api_keys_scopes_check check (cardinality(scopes) > 0 and scopes <@ array['read:branches','read:tasks','read:tickets','read:requisitions','write:devices']);
grant select, insert on public.temp_readings, public.cleaning_log, public.notice_answers to authenticated; revoke update on public.temp_readings, public.cleaning_log, public.notice_answers, public.returns from authenticated;    -- logs are written once
-- Staff who can't open the branch directory still need the names of the branches they use these tools for, and nothing else about them.
create or replace function public.industry_branches(p_company uuid) returns table(id uuid, company_id uuid, name text, timezone text, status text) language sql stable security definer set search_path = public as $$
  select b.id, b.company_id, b.name, b.timezone, b.status::text from branches b where b.company_id = p_company and (app.has_perm(p_company, 'industry', 'view', null, null, b.id) or app.support_can_read(p_company)) $$;
revoke all on function public.industry_branches(uuid) from public; grant execute on function public.industry_branches(uuid) to authenticated;
-- Notices go to every branch, so anyone who can use the tools anywhere reads them; writing one is for the central team.
alter table public.product_notices enable row level security;
create policy product_notices_sel on public.product_notices for select using (app.has_perm(company_id, 'industry', 'view') or app.support_can_read(company_id) or exists (select 1 from public.industry_branches(product_notices.company_id)));
create policy product_notices_ins on public.product_notices for insert with check (created_by = auth.uid() and app.has_perm(company_id, 'industry', 'create'));
create policy product_notices_upd on public.product_notices for update using (app.has_perm(company_id, 'industry', 'edit')) with check (app.has_perm(company_id, 'industry', 'edit'));

-- The database decides whether a reading is in range, dates it, and opens an urgent task when it isn't.
create or replace function app.guard_reading() returns trigger language plpgsql security definer set search_path = public as $$
declare p temp_points;
begin
  select * into p from temp_points where id = new.point_id and company_id = new.company_id and active; if p.id is null then raise exception 'unknown check point'; end if;
  new.branch_id := p.branch_id; new.taken_at := now(); new.taken_by := auth.uid(); new.ok := (p.min_c is null or new.celsius >= p.min_c) and (p.max_c is null or new.celsius <= p.max_c);
  if not new.ok and length(trim(coalesce(new.action_note, ''))) < 3 then raise exception '% °C is outside the safe range for %. Say what you did about it.', new.celsius, p.name; end if;
  if not new.ok then begin insert into tasks(company_id, branch_id, title, description, created_by, priority, due_at) values (p.company_id, p.branch_id, 'Check ' || p.name || ': ' || new.celsius || ' °C', 'Outside the safe range. Action taken: ' || new.action_note, auth.uid(), 'urgent', now() + interval '2 hours'); exception when others then null; end; end if;
  return new;
end $$;
create trigger guard_reading before insert on public.temp_readings for each row execute function app.guard_reading();
create or replace function app.guard_cleaning() returns trigger language plpgsql security definer set search_path = public as $$
begin select branch_id into new.branch_id from cleaning_tasks where id = new.task_id and company_id = new.company_id and active; if new.branch_id is null then raise exception 'unknown cleaning task'; end if; new.done_by := auth.uid(); new.done_at := now(); return new; end $$;
create trigger guard_cleaning before insert on public.cleaning_log for each row execute function app.guard_cleaning();

create or replace function app.guard_job() returns trigger language plpgsql security definer set search_path = public as $$
declare flow text[] := case new.kind when 'print' then array['queued','printing','finishing','ready','collected'] else array['scheduled','on_site','done'] end; o int; n int; p jobs;
begin
  if tg_op = 'INSERT' then
    new.stage := flow[1]; new.steps_done := '{}'; new.finished_at := null; new.warranty_until := null;
    if new.parent_id is not null then
      select * into p from jobs where id = new.parent_id and company_id = new.company_id; if p.id is null or p.kind <> new.kind or p.finished_at is null then raise exception 'only a finished job can be redone'; end if; if length(trim(new.reason)) < 3 then raise exception 'say why it needs redoing'; end if;
      if new.kind = 'service' and (p.warranty_until is null or p.warranty_until < current_date) then raise exception 'that job''s warranty has ended'; end if;
    end if; return new;
  end if;
  if (new.kind, new.number, new.parent_id, new.created_by, new.branch_id) is distinct from (old.kind, old.number, old.parent_id, old.created_by, old.branch_id) then raise exception 'that can''t be changed'; end if;
  if old.stage in ('collected','done','cancelled') then raise exception 'this job is finished'; end if;
  -- The person doing the job moves it along; its terms are for whoever may edit jobs.
  if auth.uid() is not null and not app.has_perm(old.company_id, 'industry', 'edit', null, null, old.branch_id) and (new.customer, new.contact, new.address, new.title, new.spec, new.due_at, new.price_minor, new.assignee_id, new.artwork, new.steps, new.warranty_months) is distinct from (old.customer, old.contact, old.address, old.title, old.spec, old.due_at, old.price_minor, old.assignee_id, old.artwork, old.steps, old.warranty_months) then raise exception 'you can''t change the job''s details' using errcode = '42501'; end if;
  if new.stage <> old.stage then
    if new.stage = 'cancelled' then if length(trim(coalesce(new.outcome_note, ''))) < 3 then raise exception 'say why it was cancelled'; end if; new.finished_at := null; return new; end if;
    o := array_position(flow, old.stage); n := array_position(flow, new.stage); if n is null or abs(n - o) <> 1 then raise exception 'a % job moves one stage at a time', old.stage; end if;
    if new.stage = 'printing' and o < n and new.artwork <> 'approved' then raise exception 'approve the artwork before printing'; end if;
    if new.stage = 'collected' and length(trim(coalesce(new.handed_to, ''))) < 2 then raise exception 'record who collected it'; end if;
    if new.stage = 'on_site' and new.assignee_id is null then raise exception 'assign a technician first'; end if;
    if new.stage = 'done' then
      if exists (select 1 from jsonb_array_elements(new.steps) s where not (s ->> 'id') = any (new.steps_done)) then raise exception 'finish every step on the checklist first'; end if;
      if not exists (select 1 from attachments a where a.subject_table = 'jobs' and a.subject_id = new.id) then raise exception 'attach a photo or signed sheet as evidence first'; end if;
      if coalesce(new.warranty_months, 0) > 0 then new.warranty_until := (current_date + make_interval(months => new.warranty_months))::date; end if;
    end if;
    if n = cardinality(flow) then new.finished_at := now(); end if;
  end if;
  return new;
end $$;
create trigger guard_job before insert or update on public.jobs for each row execute function app.guard_job();
create or replace function app.return_to_stock() returns trigger language plpgsql security definer set search_path = public as $$
begin if new.restocked then insert into stock_movements(company_id, branch_id, item_id, qty, kind, ref, note, created_by) values (new.company_id, new.branch_id, new.item_id, new.qty, 'adjustment', 'return', 'Customer return: ' || new.description, new.created_by); end if; return null; end $$;
create trigger return_to_stock after insert on public.returns for each row execute function app.return_to_stock();
create or replace function app.guard_batch() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.closed then raise exception 'this batch is closed'; end if;
  if tg_op = 'INSERT' or new.trainer_id <> old.trainer_id or new.subject <> old.subject or new.ends_on <> old.ends_on then
    if not exists (select 1 from qualifications q where q.company_id = new.company_id and q.user_id = new.trainer_id and lower(q.subject) = lower(new.subject) and (q.expires_on is null or q.expires_on >= new.ends_on)) then raise exception 'that trainer has no qualification in % that lasts until the batch ends', new.subject; end if;
  end if; return new;
end $$;
create trigger guard_batch before insert or update on public.batches for each row execute function app.guard_batch();

create or replace function app.attachable() returns text[] language sql immutable as $$ select array['tasks','approval_requests','findings','corrective_actions','tickets','goods_receipts','requisitions','projects','project_items','applicants','agreements','supplier_invoices','quotes','quote_requests','campaigns','campaign_branches','jobs'] $$;
do $$ declare d text := pg_get_functiondef('public.create_company(text,text,text,text,text,text,text)'::regprocedure); n text; begin
  n := replace(d, '{"resource":"marketing","actions":["view","edit"]}', '{"resource":"marketing","actions":["view","edit"]},{"resource":"industry","actions":["view","create","edit"]}');
  n := replace(n, '{"resource":"tickets","actions":["view","create"]}]', '{"resource":"tickets","actions":["view","create"]},{"resource":"industry","actions":["view","create"]}]');
  if n = d then raise exception 'create_company has changed: update this step'; end if; execute n; end $$;
