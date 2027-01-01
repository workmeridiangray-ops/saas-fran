-- Checklists and inspection forms a company writes itself, inspections that repeat, asking to join a company,
-- a skills register, starter forms kept by the operator, and saved dashboard views.

-- ---------- 1. Forms: a change is a new version, so what was filled in before never changes ----------
alter table checklist_templates add column family uuid not null default gen_random_uuid(), add column created_at timestamptz not null default now(),
  add column days int[] not null default '{1,2,3,4,5,6,7}' check (cardinality(days) between 1 and 7 and days <@ '{1,2,3,4,5,6,7}'), add column branch_ids uuid[] not null default '{}';
alter table inspection_templates add column family uuid not null default gen_random_uuid(), add column created_at timestamptz not null default now();
alter table checklist_templates drop constraint checklist_templates_company_id_name_key; alter table inspection_templates drop constraint inspection_templates_company_id_name_key;
create unique index checklist_templates_name on checklist_templates(company_id, lower(name)) where status = 'active';
create unique index inspection_templates_name on inspection_templates(company_id, lower(name)) where status = 'active';
-- Writing the company's forms is for people who may edit that work across the company, not anyone who may start some.
alter policy checklist_templates_ins on checklist_templates with check (app.has_perm(company_id, 'tasks', 'create') and app.has_perm(company_id, 'tasks', 'edit'));
alter policy inspection_templates_ins on inspection_templates with check (app.has_perm(company_id, 'inspections', 'create') and app.has_perm(company_id, 'inspections', 'edit'));
-- The questions of a form that has been published stay as they were; only its status may move.
create function app.form_fixed() returns trigger language plpgsql set search_path = public as $$ begin
  if current_user = 'authenticated' and (new.items is distinct from old.items or new.family <> old.family or new.company_id <> old.company_id) then raise exception 'a published form is changed by publishing a new version of it'; end if; return new; end $$;
create trigger form_fixed before update on checklist_templates for each row execute function app.form_fixed();
create trigger form_fixed before update on inspection_templates for each row execute function app.form_fixed();

-- Which checklists a branch owes on a day: the right weekday, the right branch, a day it opens, and one version of each.
create function public.checklists_due(p_company uuid, p_from date, p_to date) returns table (branch_id uuid, template_id uuid, day date) language sql stable set search_path = public as $$
  select b.id, t.id, d.day::date from branches b cross join checklist_templates t cross join generate_series(p_from, p_to, interval '1 day') d(day)
   where b.company_id = p_company and t.company_id = p_company and b.status = 'active' and t.status = 'active' and extract(isodow from d.day)::int = any (t.days) and (cardinality(t.branch_ids) = 0 or b.id = any (t.branch_ids))
     and not exists (select 1 from branch_hours h where h.branch_id = b.id and h.weekday = extract(isodow from d.day)::int and h.opens is null)
     and d.day::date >= (b.created_at at time zone b.timezone)::date and d.day::date >= (select (min(f.created_at) at time zone b.timezone)::date from checklist_templates f where f.company_id = p_company and f.family = t.family)
     and not exists (select 1 from checklist_runs r join checklist_templates o on o.id = r.template_id where r.branch_id = b.id and r.run_date = d.day::date and o.family = t.family and o.id <> t.id) $$;
grant execute on function public.checklists_due(uuid, date, date) to authenticated;

-- ---------- 2. Inspections that repeat ----------
create table inspection_schedules (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade, branch_id uuid not null, template_id uuid not null, inspector_id uuid not null,
  every text not null check (every in ('week','month','quarter','half','year')), start_on date not null, next_on date not null, notice_days int not null default 7 check (notice_days between 0 and 60), active boolean not null default true,
  created_by uuid not null, created_at timestamptz not null default now(), unique (id, company_id),
  foreign key (branch_id, company_id) references branches(id, company_id), foreign key (template_id, company_id) references inspection_templates(id, company_id), foreign key (company_id, inspector_id) references memberships(company_id, user_id));
create index inspection_schedules_due on inspection_schedules(next_on) where active;
select app.secure('inspection_schedules', 'inspections', 'branch_id'); grant select, insert, update on inspection_schedules to authenticated;
create trigger audit_inspection_schedules after insert or update or delete on inspection_schedules for each row execute function app.audit();
alter table inspections add column schedule_id uuid, add column schedule_day date, add foreign key (schedule_id, company_id) references inspection_schedules(id, company_id);
create unique index inspections_once_per_day on inspections(schedule_id, schedule_day) where schedule_id is not null;
create function app.next_visit(p_every text, p_start date, p_after date) returns date language sql immutable as $$
  select case when p_every = 'week' then app.next_repeat('week', p_start, p_after) else (select min(d) from (select (p_start + make_interval(months => n * s.step))::date d
    from (select case p_every when 'month' then 1 when 'quarter' then 3 when 'half' then 6 else 12 end step) s, generate_series(0, 1200) n) x where d > p_after) end $$;
create function app.run_inspection_schedules(p_now timestamptz default now()) returns int language plpgsql security definer set search_path = public as $$
declare s record; b record; today date; who uuid; made uuid; n int := 0; form uuid; begin
  for s in select x.* from inspection_schedules x join companies c on c.id = x.company_id where x.active and c.status in ('trial','active','past_due') and 'inspections' = any (app.company_modules(c.id))
      and x.next_on - x.notice_days <= (p_now at time zone 'UTC')::date + 1 order by x.next_on for update of x skip locked loop
    begin   -- one that can't run must not stop the others
      select * into b from branches where id = s.branch_id;
      if b.status = 'closed' then update inspection_schedules set active = false where id = s.id; continue; end if;
      if b.status not in ('active','opening') then continue; end if;          -- a paused branch is caught up when it opens again
      today := (p_now at time zone b.timezone)::date; if s.next_on - s.notice_days > today then continue; end if;
      while app.next_visit(s.every, s.start_on, s.next_on) <= today loop s.next_on := app.next_visit(s.every, s.start_on, s.next_on); end loop;   -- after an outage, only the latest
      select t.id into form from inspection_templates t where t.company_id = s.company_id and t.status = 'active' and t.family = (select family from inspection_templates where id = s.template_id) order by t.created_at desc limit 1;
      select m.user_id into who from memberships m where m.company_id = s.company_id and m.status = 'active' and m.user_id in (s.inspector_id, s.created_by) order by (m.user_id = s.inspector_id) desc limit 1;
      if form is null or who is null then
        update inspection_schedules set active = false where id = s.id;
        perform app.notify_covering(s.company_id, array[s.branch_id], 'inspections', 'edit', 'A repeating inspection has stopped: ' || b.name, case when form is null then 'The form it used is no longer in use.' else 'The people it belonged to have left.' end, '/inspections?tab=repeating'); continue;
      end if;
      made := null;
      insert into inspections(company_id, branch_id, template_id, inspector_id, scheduled_for, schedule_id, schedule_day) values (s.company_id, s.branch_id, form, who, greatest(s.next_on, today), s.id, s.next_on) on conflict do nothing returning id into made;
      update inspection_schedules set next_on = app.next_visit(s.every, s.start_on, s.next_on), template_id = form where id = s.id;
      if made is not null then n := n + 1;
        insert into notifications(company_id, user_id, title, body, href) values (s.company_id, who, 'Inspection assigned', case when who <> s.inspector_id then 'The inspector has left. Give it to someone else.' else 'Scheduled for ' || greatest(s.next_on, today) end, '/inspections/' || made);
      end if;
    exception when others then raise warning 'repeating inspection % was not written: %', s.id, sqlerrm; end;
  end loop; return n; end $$;
revoke all on function app.run_inspection_schedules(timestamptz) from public, authenticated;

-- ---------- 3. Asking to join a company ----------
-- Nobody can look companies up. Someone inside hands out the code, and every request still waits for a yes.
create table join_codes (company_id uuid primary key references companies(id) on delete cascade, code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{12}$'), created_by uuid not null, created_at timestamptz not null default now());
create table join_requests (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade, user_id uuid not null references profiles(id) on delete cascade, note text not null default '' check (length(note) <= 500),
  status text not null default 'pending' check (status in ('pending','approved','declined')), decided_by uuid, decided_at timestamptz, created_at timestamptz not null default now(), unique (id, company_id));
create unique index join_requests_one on join_requests(company_id, user_id) where status = 'pending';
create table join_attempts (user_id uuid not null, tried_at timestamptz not null default now()); create index on join_attempts(user_id, tried_at);
alter table join_codes enable row level security; alter table join_requests enable row level security; alter table join_attempts enable row level security; revoke all on join_codes, join_requests, join_attempts from authenticated, anon;
create policy join_codes_sel on join_codes for select using (app.has_perm(company_id, 'users', 'create')); create policy join_requests_sel on join_requests for select using (app.has_perm(company_id, 'users', 'create'));
grant select on join_codes, join_requests to authenticated;
create trigger audit_join_codes after insert or update or delete on join_codes for each row execute function app.audit(); create trigger audit_join_requests after insert or update or delete on join_requests for each row execute function app.audit();
create function public.set_join_code(p_company uuid, p_on boolean) returns text language plpgsql security definer set search_path = public as $$
declare letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; raw bytea := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex'); c text := ''; i int; begin
  if not app.has_perm(p_company, 'users', 'create') then raise exception 'you can''t invite people' using errcode = '42501'; end if;
  if exists (select 1 from companies where id = p_company and is_sample_data) then raise exception 'a sample workspace is only for you; create your own to invite people'; end if;
  if not p_on then delete from join_codes where company_id = p_company; return null; end if;
  foreach i in array array[0,1,2,3,4,5,16,17,18,19,20,21] loop c := c || substr(letters, 1 + get_byte(raw, i) % 32, 1); end loop;   -- bytes of two random ids that hold no fixed bits: 60 bits in all
  insert into join_codes(company_id, code, created_by) values (p_company, c, auth.uid()) on conflict (company_id) do update set code = excluded.code, created_by = excluded.created_by, created_at = now(); return c; end $$;
-- Returns what happened instead of raising, so a wrong guess is counted.
create function public.ask_to_join(p_code text, p_note text) returns text language plpgsql security definer set search_path = public as $$
declare cid uuid; me uuid := auth.uid(); who text; begin
  if me is null then raise exception 'sign in required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('join' || me::text, 0));
  if (select count(*) from join_attempts where user_id = me and tried_at > now() - interval '1 hour') >= 10 then return 'wait'; end if;
  select j.company_id into cid from join_codes j join companies c on c.id = j.company_id and c.status in ('trial','active','past_due') where j.code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if cid is null then insert into join_attempts(user_id) values (me); return 'unknown'; end if;
  if exists (select 1 from memberships where company_id = cid and user_id = me and status = 'active') then return 'member'; end if;
  if (select count(*) from join_requests where company_id = cid and user_id = me and created_at > now() - interval '30 days' and status = 'declined') >= 3 then return 'declined'; end if;
  insert into join_requests(company_id, user_id, note) values (cid, me, left(trim(coalesce(p_note, '')), 500)) on conflict do nothing; if not found then return 'waiting'; end if;
  select coalesce(nullif(display_name, ''), email::text) into who from profiles where id = me;
  insert into notifications(company_id, user_id, title, body, href) select distinct cid, m.user_id, who || ' asks to join', left(trim(coalesce(p_note, '')), 300), '/people' from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id cross join lateral jsonb_array_elements(r.grants) g
    where m.company_id = cid and m.status = 'active' and m.external_kind is null and g->>'resource' in ('*', 'users') and (g->'actions' = '"*"'::jsonb or g->'actions' ? 'create');
  return 'sent'; end $$;
create function public.my_join_requests() returns table (id uuid, company text, status text, created_at timestamptz) language sql stable security definer set search_path = public as $$
  select distinct on (r.company_id) r.id, c.name, r.status, r.created_at from join_requests r join companies c on c.id = r.company_id where r.user_id = auth.uid() and not exists (select 1 from memberships m where m.company_id = r.company_id and m.user_id = r.user_id and m.status = 'active') order by r.company_id, r.created_at desc $$;
create function public.join_queue(p_company uuid) returns table (id uuid, user_id uuid, name text, email text, note text, created_at timestamptz) language sql stable security definer set search_path = public as $$
  select r.id, r.user_id, coalesce(nullif(p.display_name, ''), p.email::text), p.email::text, r.note, r.created_at from join_requests r join profiles p on p.id = r.user_id where r.company_id = p_company and r.status = 'pending' and app.has_perm(p_company, 'users', 'create') order by r.created_at $$;
create function public.decide_join(p_id uuid, p_yes boolean) returns uuid language plpgsql security definer set search_path = public as $$
declare r join_requests; begin
  select * into r from join_requests where id = p_id for update; if not found or not app.has_perm(r.company_id, 'users', 'create') then raise exception 'you can''t invite people' using errcode = '42501'; end if;
  if r.status <> 'pending' then raise exception 'that request was already answered'; end if;
  update join_requests set status = case when p_yes then 'approved' else 'declined' end, decided_by = auth.uid(), decided_at = now() where id = p_id; return r.user_id; end $$;
revoke all on function public.set_join_code(uuid, boolean), public.ask_to_join(text, text), public.my_join_requests(), public.join_queue(uuid), public.decide_join(uuid, boolean) from public;
grant execute on function public.set_join_code(uuid, boolean), public.ask_to_join(text, text), public.my_join_requests(), public.join_queue(uuid), public.decide_join(uuid, boolean) to authenticated;
-- A role that can do everything is handed out only by someone who can do everything.
create function app.is_owner(p_company uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id cross join lateral jsonb_array_elements(r.grants) g where m.company_id = p_company and m.user_id = auth.uid() and m.status = 'active' and g->>'resource' = '*' and g->'actions' = '"*"'::jsonb) $$;
create function app.owner_gives_owner() returns trigger language plpgsql set search_path = public as $$
declare g jsonb; begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_table_name = 'roles' then g := to_jsonb(new) -> 'grants'; else select grants into g from roles where id = (to_jsonb(new) ->> 'role_id')::uuid; end if;
  if g @> '[{"resource":"*"}]' and not app.is_owner(new.company_id) then raise exception 'only an owner can give someone full access'; end if; return new; end $$;
create trigger owner_gives_owner before insert or update on invitations for each row execute function app.owner_gives_owner();
create trigger owner_gives_owner before insert or update on membership_roles for each row execute function app.owner_gives_owner();
create trigger owner_gives_owner before insert or update on roles for each row execute function app.owner_gives_owner();
revoke all on function app.is_owner(uuid) from public; grant execute on function app.is_owner(uuid) to authenticated;

-- ---------- 4. Skills ----------
create table staff_skills (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade, user_id uuid not null, skill text not null check (length(trim(skill)) between 2 and 80),
  level text not null default 'able' check (level in ('learning','able','teaches')), checked_by uuid not null, checked_on date not null, expires_on date check (expires_on >= checked_on), reminded_on date, created_at timestamptz not null default now(), unique (id, company_id), foreign key (company_id, user_id) references memberships(company_id, user_id));
create unique index staff_skills_one on staff_skills(company_id, user_id, lower(skill));
alter table staff_skills enable row level security;
create policy staff_skills_sel on staff_skills for select using ((user_id = auth.uid() and app.is_member(company_id)) or app.has_perm_over(company_id, 'people', 'edit', user_id) or app.has_perm(company_id, 'people', 'view'));
create policy staff_skills_ins on staff_skills for insert with check (checked_by = auth.uid() and (user_id <> auth.uid() or app.sole_member(company_id)) and app.has_perm_over(company_id, 'people', 'edit', user_id));
create policy staff_skills_upd on staff_skills for update using (app.has_perm_over(company_id, 'people', 'edit', user_id)) with check (checked_by = auth.uid() and (user_id <> auth.uid() or app.sole_member(company_id)) and app.has_perm_over(company_id, 'people', 'edit', user_id));
create policy staff_skills_del on staff_skills for delete using (app.has_perm_over(company_id, 'people', 'edit', user_id));
revoke all on staff_skills from authenticated, anon; grant select, insert, update, delete on staff_skills to authenticated;
create trigger audit_staff_skills after insert or update or delete on staff_skills for each row execute function app.audit();
create function app.remind_skills() returns int language plpgsql security definer set search_path = public as $$
declare s record; n int := 0; begin
  for s in select k.* from staff_skills k join companies c on c.id = k.company_id and c.status in ('trial','active','past_due') join memberships m on m.company_id = k.company_id and m.user_id = k.user_id and m.status = 'active'
     where k.expires_on between app.today(k.company_id) and app.today(k.company_id) + 30 and k.reminded_on is null for update of k skip locked loop
    insert into notifications(company_id, user_id, title, body, href) select s.company_id, u, 'A skill needs checking again: ' || s.skill, 'It runs out on ' || s.expires_on, '/staff/' || s.user_id
      from (select distinct u from unnest(array[s.user_id, s.checked_by]) u) x join memberships m on m.company_id = s.company_id and m.user_id = x.u and m.status = 'active';
    update staff_skills set reminded_on = app.today(s.company_id) where id = s.id; n := n + 1; end loop; return n; end $$;
revoke all on function app.remind_skills() from public, authenticated;

-- ---------- 5. Starter forms kept by the operator ----------
create table starter_forms (id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('checklist','inspection')), industry text not null default '', name text not null check (length(trim(name)) between 2 and 120), items text not null check (length(items) between 2 and 20000),
  name_es text, items_es text, hidden boolean not null default false, updated_at timestamptz not null default now(), created_at timestamptz not null default now(), unique (kind, industry, name));
alter table starter_forms enable row level security; revoke all on starter_forms from authenticated, anon;
-- One question on a line, as people type them: a checklist's ends in "| optional" when it may be skipped; an inspection's has "| weight | critical".
insert into starter_forms(kind, industry, name, items, name_es, items_es) values
 ('checklist','restaurants','Kitchen opening',E'Fridges and freezers at a safe temperature\nHand-wash sinks have soap and towels\nWork surfaces cleaned before food goes on them\nUse-by dates checked, out-of-date food thrown away\nNobody working who has been sick in the last 48 hours\nAllergen sheet matches today''s menu',
  'Apertura de cocina',E'Neveras y congeladores a una temperatura segura\nLos lavamanos tienen jabón y toallas\nSuperficies limpias antes de poner comida\nFechas de caducidad revisadas y comida caducada tirada\nNadie trabaja si ha estado enfermo en las últimas 48 horas\nLa hoja de alérgenos coincide con el menú de hoy'),
 ('checklist','retail','Shop floor opening',E'Fire exits clear and unlocked\nFloor dry and free of trip hazards\nPrices shown on the window display\nTill float counted\nDelivery checked against the order | optional',
  'Apertura de tienda',E'Salidas de emergencia despejadas y abiertas\nSuelo seco y sin obstáculos\nPrecios a la vista en el escaparate\nFondo de caja contado\nEntrega comprobada con el pedido | opcional'),
 ('checklist','printing','Print room start of day',E'Test page printed and colours checked\nPaper and toner enough for today''s jobs\nGuillotine guard in place\nToday''s due jobs on the board',
  'Inicio del día en imprenta',E'Página de prueba impresa y colores revisados\nPapel y tóner suficientes para los trabajos de hoy\nProtección de la guillotina colocada\nTrabajos que vencen hoy en el tablero'),
 ('checklist','education','Classroom ready',E'Register ready for each group\nRoom clean, aired and set out\nProjector and sound working\nFirst-aid kit in place\nFire route shown on the wall',
  'Aula preparada',E'Lista de asistencia lista para cada grupo\nAula limpia, ventilada y ordenada\nProyector y sonido funcionan\nBotiquín en su sitio\nRuta de evacuación a la vista'),
 ('inspection','restaurants','Food safety visit',E'Cold food kept cold, hot food kept hot | 5 | critical\nRaw and ready-to-eat food kept apart | 5 | critical\nTemperature log filled in every day | 3\nHand-washing seen during the visit | 4\nClean floors, walls and drains | 2\nNo sign of pests | 5 | critical\nAllergen information ready for customers | 4',
  'Visita de seguridad alimentaria',E'Lo frío se mantiene frío y lo caliente, caliente | 5 | critical\nAlimentos crudos y listos para comer separados | 5 | critical\nRegistro de temperaturas completo cada día | 3\nSe ve lavado de manos durante la visita | 4\nSuelos, paredes y desagües limpios | 2\nSin señales de plagas | 5 | critical\nInformación de alérgenos lista para clientes | 4'),
 ('inspection','','Health and safety visit',E'Fire exits clear | 5 | critical\nFire extinguishers in date | 4\nFirst-aid kit stocked | 3\nAccident book kept | 2\nElectrical leads and plugs undamaged | 3\nStaff know where to meet in an evacuation | 3',
  'Visita de seguridad y salud',E'Salidas de emergencia despejadas | 5 | critical\nExtintores en fecha | 4\nBotiquín completo | 3\nRegistro de accidentes al día | 2\nCables y enchufes en buen estado | 3\nEl personal conoce el punto de encuentro | 3'),
 ('inspection','','Brand standards visit',E'Outside sign clean, lit and correct | 2\nStaff greet customers within a minute | 3\nCurrent offer on display | 2\nUniform correct | 1\nToilets clean and stocked | 3',
  'Visita de imagen de marca',E'Rótulo exterior limpio, encendido y correcto | 2\nSe saluda al cliente en menos de un minuto | 3\nOferta actual expuesta | 2\nUniforme correcto | 1\nAseos limpios y con material | 3');

-- ---------- 6. Saved views on more pages, and apart for each company ----------
alter table saved_views drop constraint saved_views_page_check, add constraint saved_views_page_check check (page in ('/', '/branches', '/tasks', '/tickets', '/inspections'));
alter table saved_views drop constraint saved_views_user_id_page_name_key, add constraint saved_views_one unique (company_id, user_id, page, name);
