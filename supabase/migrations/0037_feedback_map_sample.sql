-- Customer feedback, branch positions for the map, and a sample workspace to explore.

-- ---------- Branch positions. Typed in or taken from the device; the app sends no address to anyone.
alter table public.branches add column latitude numeric(8,5) check (latitude between -90 and 90), add column longitude numeric(8,5) check (longitude between -180 and 180),
  add constraint branches_position check ((latitude is null) = (longitude is null));

-- ---------- Customer feedback
create table public.surveys (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(trim(name)) between 3 and 120), question text not null check (length(trim(question)) between 3 and 200), intro text not null default '' check (length(intro) <= 1000),
  questions jsonb not null default '[]' check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 10),   -- [{id, text, kind: score|yes_no|text}]
  low_at int not null default 2 check (low_at between 1 and 4), ask_contact boolean not null default true,
  status text not null default 'draft' check (status in ('draft','open','closed')), created_by uuid not null, created_at timestamptz not null default now(), unique (id, company_id)
);
create table public.survey_links (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, survey_id uuid not null, branch_id uuid not null,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''), created_at timestamptz not null default now(), unique (id, company_id), unique (survey_id, branch_id),
  foreign key (survey_id, company_id) references public.surveys(id, company_id) on delete cascade, foreign key (branch_id, company_id) references public.branches(id, company_id)
);
create table public.survey_responses (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, survey_id uuid not null, branch_id uuid not null,
  score int not null check (score between 1 and 5), answers jsonb not null default '{}', comment text not null default '' check (length(comment) <= 2000),
  contact text not null default '' check (length(contact) <= 200), needs_reply boolean not null default false,
  resolved_by uuid, resolved_at timestamptz, resolution text check (length(resolution) <= 1000), created_at timestamptz not null default now(), unique (id, company_id),
  foreign key (survey_id, company_id) references public.surveys(id, company_id) on delete cascade, foreign key (branch_id, company_id) references public.branches(id, company_id)
);
create index on public.survey_responses(survey_id, branch_id, created_at); create index on public.survey_responses(company_id) where needs_reply and resolved_at is null;
select app.secure('survey_links', 'marketing', 'branch_id'); select app.secure('survey_responses', 'marketing', 'branch_id');
drop policy survey_links_ins on public.survey_links; drop policy survey_links_upd on public.survey_links; drop policy survey_responses_ins on public.survey_responses; drop policy survey_responses_upd on public.survey_responses;
alter table public.surveys enable row level security;
create policy surveys_sel on public.surveys for select using (app.can_anywhere(company_id, 'marketing', 'view') or app.support_can_read(company_id));
create policy surveys_ins on public.surveys for insert with check (created_by = auth.uid() and status = 'draft' and app.has_perm(company_id, 'marketing', 'create'));
create policy surveys_upd on public.surveys for update using (app.has_perm(company_id, 'marketing', 'create')) with check (app.has_perm(company_id, 'marketing', 'create'));
grant select, insert on public.surveys to authenticated; grant update (name, question, intro, questions, low_at, ask_contact) on public.surveys to authenticated;
grant select on public.survey_links, public.survey_responses to authenticated;

-- Answers only make sense beside the questions they were given to.
create function app.survey_guard() returns trigger language plpgsql set search_path = public as $$ begin
  if old.status <> 'draft' and (new.question, new.questions) is distinct from (old.question, old.questions) then raise exception 'the questions can''t change once customers can answer'; end if;
  return new; end $$;
create trigger survey_guard before update on public.surveys for each row execute function app.survey_guard();

create function public.open_survey(p_id uuid, p_branches uuid[]) returns void language plpgsql security definer set search_path = public as $$
declare s surveys; begin
  select * into s from surveys where id = p_id for update;
  if s.id is null or not app.has_perm(s.company_id, 'marketing', 'create') then raise exception 'you cannot open this survey' using errcode = '42501'; end if;
  if coalesce(cardinality(p_branches), 0) = 0 then raise exception 'choose at least one branch'; end if;
  insert into survey_links(company_id, survey_id, branch_id) select s.company_id, s.id, b.id from branches b where b.company_id = s.company_id and b.id = any (p_branches) and b.status <> 'closed' on conflict do nothing;
  update surveys set status = 'open' where id = s.id;
end $$;
create function public.close_survey(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare s surveys; begin
  select * into s from surveys where id = p_id for update;
  if s.id is null or not app.has_perm(s.company_id, 'marketing', 'create') then raise exception 'you cannot close this survey' using errcode = '42501'; end if;
  update surveys set status = 'closed' where id = s.id and status = 'open';
end $$;

-- What a visitor with a link may see. Called by the server for the public page; never by a signed-in user's session.
create function app.feedback_page(p_token text) returns table (survey_id uuid, company_id uuid, branch_id uuid, company text, branch text, name text, question text, intro text, questions jsonb, low_at int, ask_contact boolean) language sql stable security definer set search_path = public as $$
  select s.id, c.id, b.id, c.name, b.name, s.name, s.question, s.intro, s.questions, s.low_at, s.ask_contact from survey_links l join surveys s on s.id = l.survey_id join companies c on c.id = l.company_id join branches b on b.id = l.branch_id
   where l.token = p_token and s.status = 'open' and b.status <> 'closed' and c.status in ('trial','active','past_due') and 'marketing' = any (coalesce((select p.modules from app.current_plan(c.id) p), '{}')) $$;
create function app.submit_feedback(p_token text, p_score int, p_answers jsonb, p_comment text, p_contact text) returns text language plpgsql security definer set search_path = public as $$
declare f record; n int; begin
  select * into f from app.feedback_page(p_token); if f.survey_id is null then return 'closed'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_token, 0));
  select count(*) into n from survey_responses r where r.survey_id = f.survey_id and r.branch_id = f.branch_id and r.created_at > now() - interval '10 minutes'; if n >= 30 then return 'limit'; end if;
  insert into survey_responses(company_id, survey_id, branch_id, score, answers, comment, contact, needs_reply)
    values (f.company_id, f.survey_id, f.branch_id, p_score, coalesce(p_answers, '{}'), left(coalesce(p_comment, ''), 2000), case when f.ask_contact then left(coalesce(p_contact, ''), 200) else '' end, p_score <= f.low_at);
  if p_score <= f.low_at then
    insert into notifications(company_id, user_id, title, body, href)
    select distinct f.company_id, m.user_id, 'Low score at ' || f.branch || ': ' || p_score || ' of 5', left(coalesce(p_comment, ''), 300), '/surveys/' || f.survey_id || '?tab=follow'
      from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id cross join lateral jsonb_array_elements(r.grants) g
     where m.company_id = f.company_id and g->>'resource' in ('*', 'marketing') and (g->'actions' = '"*"'::jsonb or g->'actions' ? 'edit') and app.member_covers(f.company_id, m.user_id, f.branch_id);
  end if;
  return 'ok';
end $$;
create function public.resolve_feedback(p_id uuid, p_note text, p_forget boolean) returns void language plpgsql security definer set search_path = public as $$
declare r survey_responses; begin
  select * into r from survey_responses where id = p_id for update;
  if r.id is null or not app.has_perm(r.company_id, 'marketing', 'edit', null, null, r.branch_id) then raise exception 'you cannot answer for this branch' using errcode = '42501'; end if;
  if r.resolved_at is not null then raise exception 'someone has already dealt with this'; end if;
  if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'say what you did about it'; end if;
  update survey_responses set resolved_by = auth.uid(), resolved_at = now(), resolution = left(trim(p_note), 1000), contact = case when p_forget then '' else contact end where id = p_id;
end $$;

-- ---------- Sample workspace: made-up data, one person, never invoiced, gone when it ends.
-- Only the function below makes a sample; nobody can turn a real company into one to avoid its invoices.
create function app.sample_guard() returns trigger language plpgsql set search_path = public as $$ begin
  if new.is_sample_data is distinct from old.is_sample_data and current_user in ('authenticated', 'anon') then raise exception 'a workspace can''t be turned into a sample' using errcode = '42501'; end if;
  return new; end $$;
create trigger sample_guard before update on public.companies for each row execute function app.sample_guard();
create function app.sample_alone() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if exists (select 1 from companies where id = new.company_id and is_sample_data) then raise exception 'a sample workspace is only for you; create your own to invite people'; end if;
  return new; end $$;
create trigger sample_alone before insert on public.invitations for each row execute function app.sample_alone();

create function public.create_sample_company(p_name text, p_slug text, p_country text, p_currency text, p_timezone text) returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid; begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sample' || auth.uid()::text, 0));
  if exists (select 1 from companies c join memberships m on m.company_id = c.id where m.user_id = auth.uid() and c.is_sample_data) then raise exception 'you already have a sample workspace'; end if;
  cid := public.create_company(p_name, p_slug, 'mixed', 'restaurants', p_country, p_currency, p_timezone);
  update companies set is_sample_data = true where id = cid;
  update subscriptions set plan_id = 'scale', plan_version = (select max(version) from plan_versions where plan_id = 'scale') where company_id = cid;   -- so that every part of the app is there to look at
  return cid;
end $$;

-- The purge of one company, shared by the nightly routine and by deleting a sample.
create function app.purge_company(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare t text; left_over text[]; blocked text[]; was text := coalesce(current_setting('app.purging', true), '');
begin
  perform set_config('app.purging', 'on', true);   -- lets append-only ledgers be deleted by this routine only
  insert into retained_invoices(id, company_id, subscription_id, number, plan_id, plan_version, amount_minor, currency, period_start, period_end, status, due_at, paid_at, created_at, lines, company_name)
    select i.id, i.company_id, i.subscription_id, i.number, i.plan_id, i.plan_version, i.amount_minor, i.currency, i.period_start, i.period_end, i.status, i.due_at, i.paid_at, i.created_at, i.lines, c.name from platform_invoices i join companies c on c.id = i.company_id where i.company_id = p_id;
  select array_agg(k.relname::text order by k.oid desc) into left_over from pg_class k join pg_namespace s on s.oid = k.relnamespace join pg_attribute a on a.attrelid = k.oid and a.attname = 'company_id' and not a.attisdropped
   where s.nspname = 'public' and k.relkind = 'r' and k.relname not in ('audit_log', 'retained_invoices');   -- the audit log and our own invoices are deliberately kept
  while cardinality(left_over) > 0 loop
    blocked := '{}';
    foreach t in array left_over loop
      begin execute format('delete from public.%I where company_id = $1', t) using p_id;
      exception when foreign_key_violation then blocked := blocked || t; end;
    end loop;
    if cardinality(blocked) = cardinality(left_over) then raise exception 'company % could not be purged: % still refer to each other', p_id, blocked; end if;
    left_over := blocked;
  end loop;
  insert into audit_log(company_id, actor, table_name, op, row_id, changed_fields) values (p_id, auth.uid(), 'companies', 'PURGE', p_id::text, '{retention}');
  delete from companies where id = p_id;
  perform set_config('app.purging', was, true);
end $$;
create or replace function app.purge_closed_companies(p_retention_days int default 90) returns int language plpgsql security definer set search_path = public as $$
declare c record; n int := 0;
begin
  if p_retention_days < 30 then raise exception 'retention must be at least 30 days'; end if;
  for c in select id from companies where status = 'closing' and closing_at < now() - case when is_sample_data then interval '1 day' else make_interval(days => p_retention_days) end loop
    perform app.purge_company(c.id); n := n + 1;
  end loop;
  return n;
end $$;
create function public.delete_sample_company(p_id uuid) returns void language plpgsql security definer set search_path = public as $$ begin
  if not exists (select 1 from companies where id = p_id and is_sample_data) or not app.has_perm(p_id, 'organisation', 'configure') then raise exception 'you can only delete your own sample workspace' using errcode = '42501'; end if;
  perform app.purge_company(p_id);
end $$;

do $$ declare t text; f text; begin
  foreach t in array array['surveys','survey_links'] loop execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function app.audit()', t); end loop;
  foreach f in array array['open_survey(uuid,uuid[])','close_survey(uuid)','resolve_feedback(uuid,text,boolean)','create_sample_company(text,text,text,text,text)','delete_sample_company(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
  foreach f in array array['feedback_page(text)','submit_feedback(text,int,jsonb,text,text)','purge_company(uuid)','purge_closed_companies(int)'] loop execute format('revoke execute on function app.%s from public, authenticated', f); end loop;
end $$;
