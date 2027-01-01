-- Company profile and modules, numbering, daily sales and the till check, accounting codes,
-- credit notes and refunds on platform invoices, job history, unsent mail, and the operator's own public pages.

-- ---------- Company profile ----------
-- A signed-in person could write any column of their company's row, its status and sample flag included. Only the profile is theirs to change.
alter table companies add column modules_off text[] not null default '{}' check (not ('people' = any (modules_off)) and cardinality(modules_off) <= 30),
  add column till_tolerance_minor bigint not null default 0 check (till_tolerance_minor between 0 and 100000000);
revoke update on companies from authenticated, anon;
grant update (name, industry, operating_model, country, timezone, fiscal_year_start_month, till_tolerance_minor) on companies to authenticated;
create function app.company_zone() returns trigger language plpgsql set search_path = public as $$ begin
  begin perform now() at time zone new.timezone; exception when others then raise exception 'that time zone isn''t known'; end; return new; end $$;
create trigger company_zone before insert or update of timezone on companies for each row execute function app.company_zone();

-- A company's own row has no company_id, so changes to it were logged where nobody in the company could see them.
create or replace function app.audit() returns trigger language plpgsql security definer set search_path = public as $$
declare cid uuid; rid text; fields text[];
begin
  cid := coalesce((to_jsonb(new)->>'company_id'), (to_jsonb(old)->>'company_id'))::uuid;
  rid := coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id', to_jsonb(new)->>'term', to_jsonb(old)->>'term', to_jsonb(new)->>'priority', to_jsonb(old)->>'priority');   -- a few settings are known by name, not id
  if tg_table_name = 'companies' then cid := rid::uuid; end if;
  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into fields
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
    where n.value is distinct from o.value;
    if fields is null then return new; end if;
  end if;
  insert into audit_log(company_id, actor, table_name, op, row_id, changed_fields)
  values (cid, auth.uid(), tg_table_name, tg_op, rid, fields);
  return coalesce(new, old);
end $$;

-- Settings that changed without a trace until now.
do $$ declare t text; begin foreach t in array array['terminology','checklist_templates','inspection_templates','sla_policies','company_branding'] loop
  execute format('create trigger audit_%s after insert or update or delete on %I for each row execute function app.audit()', t, t); end loop; end $$;

-- ---------- Modules the company doesn't use ----------
create function public.set_modules(p_company uuid, p_off text[]) returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_perm(p_company, 'studio', 'configure') then raise exception 'you cannot change the modules' using errcode = '42501'; end if;
  if 'people' = any (p_off) then raise exception 'People can''t be switched off: it is where access is managed'; end if;
  if exists (select 1 from unnest(p_off) m where not exists (select 1 from plan_versions v where m = any (v.modules))) then raise exception 'that module doesn''t exist'; end if;
  update companies set modules_off = (select coalesce(array_agg(distinct m order by m), '{}') from unnest(p_off) m) where id = p_company;
end $$;
revoke all on function public.set_modules(uuid, text[]) from public; grant execute on function public.set_modules(uuid, text[]) to authenticated;
-- What a company can use: what its plan has, less what it switched off.
create function app.company_modules(p_company uuid) returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array(select m from unnest(p.modules) m where m <> all (c.modules_off)), '{}') from companies c left join lateral (select * from app.current_plan(c.id)) p on true where c.id = p_company $$;
create or replace function app.feedback_page(p_token text) returns table (survey_id uuid, company_id uuid, branch_id uuid, company text, branch text, name text, question text, intro text, questions jsonb, low_at int, ask_contact boolean) language sql stable security definer set search_path = public as $$
  select s.id, c.id, b.id, c.name, b.name, s.name, s.question, s.intro, s.questions, s.low_at, s.ask_contact from survey_links l join surveys s on s.id = l.survey_id join companies c on c.id = l.company_id join branches b on b.id = l.branch_id
   where l.token = p_token and s.status = 'open' and b.status <> 'closed' and c.status in ('trial','active','past_due') and 'marketing' = any (app.company_modules(c.id)) $$;
-- Repeating tasks wait while the company has tasks switched off; when it is back, only the latest day is written.
create or replace function app.run_task_schedules(p_now timestamptz default now()) returns int language plpgsql security definer set search_path = public as $$
declare s record; tz text; today date; who uuid; task uuid; n int := 0;
begin
  for s in select x.*, c.timezone ctz from task_schedules x join companies c on c.id = x.company_id
    where x.active and c.status in ('trial','active','past_due') and not ('tasks' = any (c.modules_off)) and x.next_on <= (p_now at time zone 'UTC')::date + 1 order by x.next_on for update of x skip locked loop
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

-- ---------- Numbering ----------
create table number_formats (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade,
  kind text not null check (kind in ('ticket','requisition','po','quote_request','supplier_return','agreement','royalty','credit_note','pay')),
  prefix text not null check (prefix ~ '^[A-Z0-9][A-Z0-9/-]{0,9}$'), digits int not null check (digits between 1 and 8), unique (company_id, kind));
alter table number_formats enable row level security;
create policy number_formats_sel on number_formats for select using (app.is_member(company_id) or app.support_can_read(company_id));
grant select on number_formats to authenticated;
create trigger audit_number_formats after insert or update or delete on number_formats for each row execute function app.audit();
-- Shorter than the number never cuts it: lpad() alone turned the 10,000th ticket back into 1000.
create function app.pad_number(n bigint, digits int) returns text language sql immutable as $$ select lpad(n::text, greatest(digits, length(n::text)), '0') $$;
create or replace function app.next_number(p_company uuid, p_kind text, p_prefix text) returns text language plpgsql security definer set search_path = public as $$
declare n bigint; f number_formats;
begin
  if not app.is_member(p_company) then raise exception 'not a member of this company' using errcode = '42501'; end if;
  insert into company_counters(company_id, kind, last) values (p_company, p_kind, 1)
  on conflict (company_id, kind) do update set last = company_counters.last + 1 returning last into n;
  select * into f from number_formats where company_id = p_company and kind = p_kind;
  return coalesce(f.prefix, p_prefix) || '-' || app.pad_number(n, coalesce(f.digits, 4));
end $$;
create or replace function app.next_number_system(p_company uuid, p_kind text, p_prefix text) returns text language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  insert into company_counters(company_id, kind, last) values (p_company, p_kind, 1)
  on conflict (company_id, kind) do update set last = company_counters.last + 1 returning last into n;
  return p_prefix || '-' || to_char(now(), 'YYYYMM') || '-' || substr(p_company::text, 1, 4) || '-' || app.pad_number(n, 4);
end $$;
-- The next number can only move forward, so a number is never given twice.
create function public.set_numbering(p_company uuid, p_kind text, p_prefix text, p_digits int, p_next bigint) returns void language plpgsql security definer set search_path = public as $$
declare was bigint;
begin
  if not app.has_perm(p_company, 'studio', 'configure') then raise exception 'you cannot change the numbering' using errcode = '42501'; end if;
  insert into company_counters(company_id, kind, last) values (p_company, p_kind, 0) on conflict do nothing;
  select last into was from company_counters where company_id = p_company and kind = p_kind for update;
  if p_next is not null and p_next <= was then raise exception 'the next number must be % or higher', was + 1; end if;
  if p_next > 99999999 then raise exception 'that number is too high'; end if;
  insert into number_formats(company_id, kind, prefix, digits) values (p_company, p_kind, p_prefix, p_digits) on conflict (company_id, kind) do update set prefix = excluded.prefix, digits = excluded.digits;
  if p_next is not null then update company_counters set last = p_next - 1 where company_id = p_company and kind = p_kind; end if;
end $$;
-- The next number of each kind, for the settings page.
create function public.numbering(p_company uuid) returns table (kind text, next bigint) language sql stable security definer set search_path = public as $$
  select c.kind, c.last + 1 from company_counters c where c.company_id = p_company and app.has_perm(p_company, 'studio', 'view') $$;
revoke all on function public.set_numbering(uuid, text, text, int, bigint), public.numbering(uuid) from public;
grant execute on function public.set_numbering(uuid, text, text, int, bigint), public.numbering(uuid) to authenticated;

-- ---------- Daily sales and the till check ----------
create table daily_sales (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade, branch_id uuid not null references branches(id), day date not null,
  gross_minor bigint not null check (gross_minor >= 0), refunds_minor bigint not null default 0 check (refunds_minor >= 0 and refunds_minor <= gross_minor),
  cash_minor bigint not null default 0 check (cash_minor >= 0), card_minor bigint not null default 0 check (card_minor >= 0), other_minor bigint not null default 0 check (other_minor >= 0),
  paid_out_minor bigint not null default 0 check (paid_out_minor >= 0),
  difference_minor bigint generated always as (cash_minor + card_minor + other_minor + paid_out_minor - (gross_minor - refunds_minor)) stored,
  note text not null default '' check (length(note) <= 500), status text not null default 'submitted' check (status in ('submitted','checked','sent_back')),
  submitted_by uuid references profiles(id), submitted_at timestamptz not null default now(), checked_by uuid references profiles(id), checked_at timestamptz, check_note text not null default '' check (length(check_note) <= 500), unique (branch_id, day));
create index daily_sales_by_day on daily_sales(company_id, day desc);
alter table daily_sales enable row level security;
create policy daily_sales_sel on daily_sales for select using (app.has_perm(company_id, 'sales', 'view', null, null, branch_id) or app.support_can_read(company_id));
grant select on daily_sales to authenticated;
create trigger audit_daily_sales after insert or update or delete on daily_sales for each row execute function app.audit();
create trigger closed_month_daily before insert or update or delete on daily_sales for each row execute function app.guard_closed_month('day');
create function public.submit_day(p_branch uuid, p_day date, p_gross bigint, p_refunds bigint, p_cash bigint, p_card bigint, p_other bigint, p_paid_out bigint, p_note text) returns uuid language plpgsql security definer set search_path = public as $$
declare b branches; was daily_sales; allowed bigint; gap bigint; out_id uuid;
begin
  select * into b from branches where id = p_branch;
  if b.id is null or not app.has_perm(b.company_id, 'sales', 'create', null, null, b.id) then raise exception 'you cannot send sales for this branch' using errcode = '42501'; end if;
  if p_day > (now() at time zone b.timezone)::date then raise exception 'that day hasn''t started yet'; end if;
  if p_refunds > p_gross then raise exception 'the refunds are more than the sales'; end if;
  select till_tolerance_minor into allowed from companies where id = b.company_id;
  gap := p_cash + p_card + p_other + p_paid_out - (p_gross - p_refunds);
  if abs(gap) > allowed and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'the money doesn''t match the till: say why in the note'; end if;
  select * into was from daily_sales where branch_id = b.id and day = p_day for update;
  if was.status = 'checked' then raise exception 'that day has been checked and can''t be changed'; end if;
  insert into daily_sales(company_id, branch_id, day, gross_minor, refunds_minor, cash_minor, card_minor, other_minor, paid_out_minor, note, submitted_by)
    values (b.company_id, b.id, p_day, p_gross, p_refunds, p_cash, p_card, p_other, p_paid_out, trim(coalesce(p_note, '')), auth.uid())
  on conflict (branch_id, day) do update set gross_minor = excluded.gross_minor, refunds_minor = excluded.refunds_minor, cash_minor = excluded.cash_minor, card_minor = excluded.card_minor, other_minor = excluded.other_minor,
    paid_out_minor = excluded.paid_out_minor, note = excluded.note, submitted_by = excluded.submitted_by, submitted_at = now(), status = 'submitted', checked_by = null, checked_at = null where daily_sales.status <> 'checked'
  returning id into out_id;
  if out_id is null then raise exception 'that day has been checked and can''t be changed'; end if;
  return out_id;
end $$;
create function public.check_day(p_id uuid, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare d daily_sales; begin
  select * into d from daily_sales where id = p_id for update;
  if d.id is null or not (app.has_perm(d.company_id, 'sales', 'edit', null, null, d.branch_id) or app.has_perm(d.company_id, 'royalties', 'create', null, null, d.branch_id)) then raise exception 'you cannot check this branch''s sales' using errcode = '42501'; end if;
  if d.status <> 'submitted' then raise exception 'that day isn''t waiting to be checked'; end if;
  if d.submitted_by = auth.uid() then raise exception 'someone else has to check the sales you sent'; end if;
  if not p_ok and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'say what needs another look'; end if;
  update daily_sales set status = case when p_ok then 'checked' else 'sent_back' end, checked_by = auth.uid(), checked_at = now(), check_note = left(trim(coalesce(p_note, '')), 500) where id = d.id;
  if not p_ok then insert into notifications(company_id, user_id, title, body, href) select d.company_id, d.submitted_by, 'Daily sales sent back', d.day || ': ' || left(p_note, 300), '/royalties?tab=daily&day=' || d.day where d.submitted_by is not null; end if;
end $$;
-- The month's report, added up from its days.
create function public.report_month(p_branch uuid, p_month date) returns void language plpgsql security definer set search_path = public as $$
declare b branches; g bigint; r bigint; n int; waiting int;
begin
  select * into b from branches where id = p_branch;
  if b.id is null or not app.has_perm(b.company_id, 'sales', 'create', null, null, b.id) then raise exception 'you cannot send sales for this branch' using errcode = '42501'; end if;
  if extract(day from p_month) <> 1 or p_month + interval '1 month' > app.today(b.company_id) then raise exception 'only a month that has ended can be added up'; end if;
  select sum(gross_minor), sum(refunds_minor), count(*), count(*) filter (where status = 'sent_back') into g, r, n, waiting from daily_sales where branch_id = b.id and day >= p_month and day < p_month + interval '1 month';
  if n = 0 then raise exception 'there are no daily sales in that month'; end if;
  if waiting > 0 then raise exception '% days were sent back and are still to be corrected', waiting; end if;
  if exists (select 1 from sales_reports where branch_id = b.id and period = p_month) then raise exception 'that month already has a sales report'; end if;
  insert into sales_reports(company_id, branch_id, period, gross_minor, exclusions_minor, note, submitted_by) values (b.company_id, b.id, p_month, g, r, 'From ' || n || ' daily reports', auth.uid());
end $$;
revoke all on function public.submit_day(uuid, date, bigint, bigint, bigint, bigint, bigint, bigint, text), public.check_day(uuid, boolean, text), public.report_month(uuid, date) from public;
grant execute on function public.submit_day(uuid, date, bigint, bigint, bigint, bigint, bigint, bigint, text), public.check_day(uuid, boolean, text), public.report_month(uuid, date) to authenticated;

-- ---------- Accounting codes ----------
create table account_codes (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade,
  key text not null check (key in ('bank','receivable','royalty_income','sales','takings','payables','purchases')), code text not null check (length(code) between 1 and 30), unique (company_id, key));
alter table account_codes enable row level security;
create policy account_codes_sel on account_codes for select using (app.has_perm(company_id, 'royalties', 'view') or app.support_can_read(company_id));
create policy account_codes_ins on account_codes for insert with check (app.has_perm(company_id, 'royalties', 'configure'));
create policy account_codes_upd on account_codes for update using (app.has_perm(company_id, 'royalties', 'configure')) with check (app.has_perm(company_id, 'royalties', 'configure'));
create policy account_codes_del on account_codes for delete using (app.has_perm(company_id, 'royalties', 'configure'));
grant select, insert, update, delete on account_codes to authenticated;
create trigger audit_account_codes after insert or update or delete on account_codes for each row execute function app.audit();

-- ---------- Credit notes and refunds on the platform's own invoices ----------
create table platform_credits (id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade, invoice_id uuid not null references platform_invoices(id) on delete cascade,
  number text not null unique, amount_minor bigint not null check (amount_minor > 0), currency text not null, reason text not null check (length(reason) between 3 and 500),
  method text not null check (method in ('card','other')), status text not null default 'pending' check (status in ('pending','done','failed')), reference text, problem text,
  created_by uuid references profiles(id) on delete set null, created_at timestamptz not null default now(), settled_at timestamptz);
create index platform_credits_by_invoice on platform_credits(invoice_id);
alter table platform_credits enable row level security;
create policy platform_credits_sel on platform_credits for select using (app.has_perm(company_id, 'billing', 'view'));
grant select on platform_credits to authenticated;
create trigger audit_platform_credits after insert or update or delete on platform_credits for each row execute function app.audit();
alter table payment_attempts add column refunded_at timestamptz, add column refund_reference text;
alter table retained_invoices add column credits jsonb not null default '[]';
-- Writes the credit first, so money is only ever sent back against a record. Called by the server for platform billing staff.
create function app.start_credit(p_invoice uuid, p_amount bigint, p_reason text, p_method text, p_reference text, p_by uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare i platform_invoices; used bigint; out_id uuid;
begin
  select * into i from platform_invoices where id = p_invoice for update;
  if i.id is null then raise exception 'invoice not found'; end if;
  if i.status <> 'paid' then raise exception 'only a paid invoice can be credited; void an unpaid one'; end if;
  select coalesce(sum(amount_minor), 0) into used from platform_credits where invoice_id = i.id and status <> 'failed';
  if p_amount > i.amount_minor - used then raise exception 'that is more than is left on the invoice'; end if;
  if p_method = 'card' and not exists (select 1 from payment_attempts where invoice_id = i.id and status = 'paid') then raise exception 'this invoice wasn''t paid by card'; end if;
  insert into platform_credits(company_id, invoice_id, number, amount_minor, currency, reason, method, status, reference, created_by, settled_at)
    values (i.company_id, i.id, app.next_number_system(i.company_id, 'saas_credit', 'CRN'), p_amount, i.currency, p_reason, p_method, case when p_method = 'card' then 'pending' else 'done' end, p_reference, p_by, case when p_method = 'card' then null else now() end) returning id into out_id;
  return out_id;
end $$;
create or replace function app.purge_company(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare t text; left_over text[]; blocked text[]; was text := coalesce(current_setting('app.purging', true), '');
begin
  perform set_config('app.purging', 'on', true);   -- lets append-only ledgers be deleted by this routine only
  insert into retained_invoices(id, company_id, subscription_id, number, plan_id, plan_version, amount_minor, currency, period_start, period_end, status, due_at, paid_at, created_at, lines, company_name, credits)
    select i.id, i.company_id, i.subscription_id, i.number, i.plan_id, i.plan_version, i.amount_minor, i.currency, i.period_start, i.period_end, i.status, i.due_at, i.paid_at, i.created_at, i.lines, c.name,
      coalesce((select jsonb_agg(jsonb_build_object('number', k.number, 'amount_minor', k.amount_minor, 'reason', k.reason, 'status', k.status, 'reference', k.reference, 'created_at', k.created_at) order by k.created_at) from platform_credits k where k.invoice_id = i.id), '[]')
      from platform_invoices i join companies c on c.id = i.company_id where i.company_id = p_id;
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

-- ---------- Job history and unsent mail (server only) ----------
create table job_runs (id bigint generated always as identity primary key, job text not null, started_at timestamptz not null default now(), finished_at timestamptz, ok boolean, detail jsonb not null default '{}', problem text);
create index job_runs_latest on job_runs(job, started_at desc);
alter table job_runs enable row level security;
revoke all on job_runs from authenticated, anon;
alter table identity.outbox add column attempts int not null default 0, add column tried_at timestamptz, add column problem text, add column attachments jsonb;

-- ---------- Public pages written by the operator ----------
-- Every change is a new version, so what people agreed to on a given day can be looked up.
create table site_pages (id uuid primary key default gen_random_uuid(), key text not null check (key in ('about','privacy','terms','cancellation','cookies')), version int not null,
  title text not null, body text not null, title_es text, body_es text, hidden boolean not null default false, created_by uuid references profiles(id) on delete set null, published_at timestamptz not null default now(), unique (key, version));
alter table site_pages enable row level security;
revoke all on site_pages from authenticated, anon;

revoke execute on function app.start_credit(uuid, bigint, text, text, text, uuid), app.company_modules(uuid) from public, authenticated;
