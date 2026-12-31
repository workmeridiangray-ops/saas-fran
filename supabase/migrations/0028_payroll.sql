-- Time clock and gross payroll. Clock terminals identify people by staff number only: no fingerprint, face or other biometric data is ever accepted or stored.
-- Payroll stops at gross pay. Tax, social contributions and payslips belong to the country's payroll provider, which the export feeds.
create table public.staff_numbers (company_id uuid not null references public.companies(id) on delete cascade, user_id uuid not null, staff_no text not null check (staff_no ~ '^[A-Za-z0-9-]{1,20}$'),
  primary key (company_id, user_id), unique (company_id, staff_no), foreign key (company_id, user_id) references public.memberships(company_id, user_id));
create table public.pay_settings (company_id uuid primary key references public.companies(id) on delete cascade, overtime_after_minutes int not null default 2400 check (overtime_after_minutes between 0 and 10080), overtime_multiplier numeric(4,2) not null default 1.5 check (overtime_multiplier between 1 and 5), leave_minutes_per_day int not null default 0 check (leave_minutes_per_day between 0 and 1440));
create table public.pay_rates (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, user_id uuid not null, kind text not null check (kind in ('hourly','monthly','none')), rate_minor bigint not null check (rate_minor >= 0 and rate_minor < 100000000000), effective_from date not null,
  created_by uuid not null, created_at timestamptz not null default now(), unique (company_id, user_id, effective_from), foreign key (company_id, user_id) references public.memberships(company_id, user_id), check ((kind = 'none') = (rate_minor = 0))
);
create table public.pay_runs (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, number text not null, from_date date not null, to_date date not null, status text not null default 'draft' check (status in ('draft','approved','paid','cancelled')),
  created_by uuid not null, created_at timestamptz not null default now(), approved_by uuid, approved_at timestamptz, paid_at timestamptz, cancel_reason text, unique (id, company_id), unique (company_id, number), check (to_date >= from_date and to_date - from_date <= 45),
  exclude using gist (company_id with =, daterange(from_date, to_date, '[]') with &&) where (status <> 'cancelled')     -- a day is never paid by two runs
);
create table public.pay_lines (
  company_id uuid not null, run_id uuid not null, user_id uuid not null, regular_minutes int not null, overtime_minutes int not null, leave_minutes int not null, unpriced_minutes int not null,
  hourly_minor bigint not null, overtime_minor bigint not null, leave_minor bigint not null, salary_minor bigint not null, adjust_minor bigint not null, gross_minor bigint generated always as (hourly_minor + overtime_minor + leave_minor + salary_minor + adjust_minor) stored,
  primary key (run_id, user_id), foreign key (run_id, company_id) references public.pay_runs(id, company_id) on delete cascade
);
create table public.pay_adjustments (id uuid primary key default gen_random_uuid(), company_id uuid not null, run_id uuid not null, user_id uuid not null, label text not null check (length(trim(label)) between 3 and 120), amount_minor bigint not null check (amount_minor <> 0), created_by uuid not null, created_at timestamptz not null default now(),
  foreign key (run_id, company_id) references public.pay_runs(id, company_id) on delete cascade, foreign key (company_id, user_id) references public.memberships(company_id, user_id));
create table public.time_entries (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, user_id uuid not null, clock_in timestamptz not null, clock_out timestamptz, break_minutes int not null default 0 check (break_minutes between 0 and 480),
  work_day date not null, minutes int, source text not null check (source in ('app','device','manual')), status text not null default 'open' check (status in ('open','pending','approved','rejected')), note text not null default '' check (length(note) <= 500), change_reason text, decided_by uuid, decision_note text, pay_run_id uuid, created_at timestamptz not null default now(),
  unique (id, company_id), foreign key (branch_id, company_id) references public.branches(id, company_id), foreign key (company_id, user_id) references public.memberships(company_id, user_id), foreign key (pay_run_id, company_id) references public.pay_runs(id, company_id),
  check ((status = 'open') = (clock_out is null)), check (clock_out is null or (clock_out > clock_in and clock_out - clock_in <= interval '16 hours')), check (minutes is null or minutes >= 0), check (pay_run_id is null or status = 'approved'),
  exclude using gist (company_id with =, user_id with =, (case when clock_out is null then tstzrange(clock_in, clock_in, '[]') else tstzrange(clock_in, clock_out) end) with &&) where (status <> 'rejected')   -- an open entry only holds its start, so a terminal that was offline can still report an earlier shift
);
create unique index time_entries_one_open on public.time_entries(company_id, user_id) where status = 'open';
create index time_entries_day on public.time_entries(company_id, work_day);
create table public.clock_punches (
  id bigint generated always as identity primary key, company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, user_id uuid, staff_no text not null, at timestamptz not null, direction text not null check (direction in ('in','out','toggle')), external_id text not null, result text not null check (result in ('in','out','problem')), problem text, resolved boolean not null default false, received_at timestamptz not null default now(),
  unique (company_id, external_id), foreign key (branch_id, company_id) references public.branches(id, company_id)
);

create or replace function app.time_entry_calc() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.pay_run_id is not null and new.pay_run_id is not null then raise exception 'that time is in an approved pay run and can''t be changed'; end if;
  select (new.clock_in at time zone b.timezone)::date into new.work_day from branches b where b.id = new.branch_id;
  new.minutes := case when new.clock_out is null then null else floor(extract(epoch from new.clock_out - new.clock_in) / 60)::int - new.break_minutes end;
  if new.minutes < 0 then raise exception 'the break is longer than the time worked'; end if;
  return new;
end $$;
create trigger time_entry_calc before insert or update on public.time_entries for each row execute function app.time_entry_calc();

-- Pay is for whoever holds the "sensitive" permission on people, company-wide. Everyone sees their own time, rate and approved pay.
create or replace function app.sees_pay(p_company uuid) returns boolean language sql stable security definer set search_path = public as $$ select app.has_perm(p_company, 'people', 'sensitive') $$;
create or replace function app.my_final_run(p_run uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pay_lines l join pay_runs r on r.id = l.run_id where l.run_id = p_run and l.user_id = auth.uid() and r.status in ('approved','paid')) $$;
do $$ declare t text; begin foreach t in array array['staff_numbers','pay_settings','pay_rates','pay_runs','pay_lines','pay_adjustments','time_entries','clock_punches'] loop execute format('alter table public.%I enable row level security', t); execute format('grant select on public.%I to authenticated', t); end loop;
  foreach t in array array['staff_numbers','pay_settings','pay_rates','pay_runs','pay_adjustments','time_entries'] loop execute format('create trigger audit_%s after insert or update or delete on public.%I for each row execute function app.audit()', t, t); end loop; end $$;
create policy staff_numbers_sel on public.staff_numbers for select using (user_id = auth.uid() or app.has_perm(company_id, 'people', 'edit'));
create policy pay_settings_sel on public.pay_settings for select using (app.sees_pay(company_id));
create policy pay_rates_sel on public.pay_rates for select using (user_id = auth.uid() or app.sees_pay(company_id));
create policy pay_runs_sel on public.pay_runs for select using (app.sees_pay(company_id) or app.my_final_run(id));
create policy pay_lines_sel on public.pay_lines for select using (app.sees_pay(company_id) or (user_id = auth.uid() and app.my_final_run(run_id)));
create policy pay_adjustments_sel on public.pay_adjustments for select using (app.sees_pay(company_id) or (user_id = auth.uid() and app.my_final_run(run_id)));
create policy time_entries_sel on public.time_entries for select using (app.has_perm(company_id, 'people', 'view', null, null, branch_id, null, user_id) or (user_id = auth.uid() and app.is_member(company_id)));
create policy clock_punches_sel on public.clock_punches for select using (app.has_perm(company_id, 'people', 'edit', null, null, branch_id));
-- There are no write policies: everything below goes through a function that checks who, where and when.

create or replace function app.can_work_at(p_company uuid, p_branch uuid) returns boolean language sql stable security definer set search_path = public as $$
  select app.has_perm(p_company, 'people', 'view', null, null, p_branch, null, auth.uid()) and exists (select 1 from branches b where b.id = p_branch and b.company_id = p_company and b.status in ('active','opening'))
     and exists (select 1 from memberships m where m.company_id = p_company and m.user_id = auth.uid() and m.status = 'active' and m.external_kind is null) $$;
create or replace function public.work_branches(p_company uuid) returns table (id uuid, name text, timezone text) language sql stable security definer set search_path = public as $$
  select b.id, b.name, b.timezone from branches b where b.company_id = p_company and app.has_perm(p_company, 'people', 'view', null, null, b.id, null, auth.uid()) order by b.name $$;
create or replace function public.clock_in(p_company uuid, p_branch uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.can_work_at(p_company, p_branch) then raise exception 'you can''t clock in at that branch' using errcode = '42501'; end if;
  if exists (select 1 from time_entries where company_id = p_company and user_id = auth.uid() and status = 'open') then raise exception 'you''re already clocked in'; end if;
  insert into time_entries(company_id, branch_id, user_id, clock_in, work_day, source) values (p_company, p_branch, auth.uid(), now(), current_date, 'app');
exception when exclusion_violation or unique_violation then raise exception 'you''re already clocked in';
end $$;
create or replace function public.clock_out(p_company uuid, p_break int, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare e time_entries;
begin
  select * into e from time_entries where company_id = p_company and user_id = auth.uid() and status = 'open' for update;
  if e.id is null then raise exception 'you''re not clocked in'; end if;
  if now() - e.clock_in > interval '16 hours' then raise exception 'you clocked in more than 16 hours ago. Correct the time you finished instead'; end if;
  update time_entries set clock_out = greatest(now(), clock_in + interval '1 second'), break_minutes = coalesce(p_break, 0), note = left(coalesce(p_note, ''), 500), status = 'pending' where id = e.id;
end $$;
-- Add missing time or correct an entry. People may do it for themselves until it's approved; someone who may edit people can do it for their branches. Either way it needs approval again.
create or replace function public.time_fix(p_company uuid, p_id uuid, p_user uuid, p_branch uuid, p_in timestamptz, p_out timestamptz, p_break int, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare e time_entries; who uuid := p_user;
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why the time is being added or changed'; end if;
  if p_id is not null then select * into e from time_entries where id = p_id and company_id = p_company for update; if e.id is null then raise exception 'unknown entry'; end if; who := e.user_id; if e.pay_run_id is not null then raise exception 'that time is in an approved pay run and can''t be changed'; end if; end if;
  if not ((app.has_perm(p_company, 'people', 'edit', null, null, p_branch) and (e.id is null or app.has_perm(p_company, 'people', 'edit', null, null, e.branch_id)))
       or (who = auth.uid() and app.can_work_at(p_company, p_branch) and coalesce(e.status, 'pending') <> 'approved')) then raise exception 'you can''t change that person''s time' using errcode = '42501'; end if;
  if not exists (select 1 from memberships m where m.company_id = p_company and m.user_id = who and m.external_kind is null and (e.id is not null or m.status = 'active')) or not exists (select 1 from branches b where b.id = p_branch and b.company_id = p_company) then raise exception 'unknown person or branch'; end if;
  if p_out > now() + interval '1 minute' then raise exception 'time can''t be recorded before it''s worked'; end if;
  if p_out <= p_in or p_out - p_in > interval '16 hours' then raise exception 'the finish must be after the start, and within 16 hours of it'; end if;
  if exists (select 1 from time_entries o where o.company_id = p_company and o.user_id = who and o.status = 'open' and o.id is distinct from p_id and o.clock_in < p_out) then raise exception 'that overlaps other time recorded for the same person'; end if;
  if e.id is null then insert into time_entries(company_id, branch_id, user_id, clock_in, clock_out, break_minutes, work_day, source, status, change_reason) values (p_company, p_branch, who, p_in, p_out, coalesce(p_break, 0), current_date, 'manual', 'pending', trim(p_reason));
  else update time_entries set branch_id = p_branch, clock_in = p_in, clock_out = p_out, break_minutes = coalesce(p_break, 0), status = 'pending', change_reason = trim(p_reason), decided_by = null, decision_note = null where id = e.id; end if;
exception when exclusion_violation then raise exception 'that overlaps other time recorded for the same person';
end $$;
create or replace function public.time_decide(p_company uuid, p_ids uuid[], p_ok boolean, p_note text) returns int language plpgsql security definer set search_path = public as $$
declare e time_entries; n int := 0;
begin
  if not p_ok and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'say why the time is refused'; end if;
  for e in select * from time_entries where id = any (p_ids) and company_id = p_company and status = 'pending' order by id for update loop
    if not app.has_perm(p_company, 'people', 'approve', null, null, e.branch_id) then raise exception 'you can''t approve time at that branch' using errcode = '42501'; end if;
    if e.user_id = auth.uid() and not app.sole_member(p_company) then raise exception 'someone else must approve your own time'; end if;
    update time_entries set status = case when p_ok then 'approved' else 'rejected' end, decided_by = auth.uid(), decision_note = nullif(trim(coalesce(p_note, '')), '') where id = e.id; n := n + 1;
    if not p_ok then insert into notifications(company_id, user_id, title, body, href) values (p_company, e.user_id, 'Your time on ' || to_char(e.work_day, 'DD Mon') || ' was refused', p_note, '/time'); end if;
  end loop;
  return n;
end $$;

-- A terminal's punch. Called by the API with the company its key belongs to. Anything that can't be matched is kept as a problem for the manager, never dropped.
create or replace function app.device_punch(p_company uuid, p_branch text, p_staff text, p_at timestamptz, p_dir text, p_ext text) returns table (result text, problem text) language plpgsql security definer set search_path = public as $$
declare b branches; u uuid; e time_entries; r text; why text;
begin
  select * into b from branches x where x.company_id = p_company and x.code = upper(p_branch); if b.id is null then return query select 'problem'::text, 'no branch with that code'::text; return; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || p_staff, 7));
  if exists (select 1 from clock_punches c where c.company_id = p_company and c.external_id = p_ext) then return query select c.result, c.problem from clock_punches c where c.company_id = p_company and c.external_id = p_ext; return; end if;   -- a terminal may resend
  select s.user_id into u from staff_numbers s join memberships m on m.company_id = s.company_id and m.user_id = s.user_id and m.status = 'active' where s.company_id = p_company and s.staff_no = p_staff;
  r := 'problem';
  if u is null then why := 'nobody active has that staff number';
  elsif p_at > now() + interval '5 minutes' then why := 'the terminal''s clock is ahead';
  elsif p_at < now() - interval '7 days' then why := 'older than seven days';
  else
    select * into e from time_entries t where t.company_id = p_company and t.user_id = u and t.status = 'open' for update;
    begin
      if e.id is null and p_dir in ('in','toggle') then insert into time_entries(company_id, branch_id, user_id, clock_in, work_day, source) values (p_company, b.id, u, p_at, current_date, 'device'); r := 'in';
      elsif e.id is null then why := 'clocked out without clocking in';
      elsif p_dir = 'in' then why := 'clocked in again without clocking out';
      elsif p_at <= e.clock_in then why := 'finish is before the start';
      elsif p_at - e.clock_in > interval '16 hours' then why := 'more than 16 hours after clocking in';
      else update time_entries set clock_out = p_at, status = 'pending' where id = e.id; r := 'out'; end if;
    exception when exclusion_violation or unique_violation then r := 'problem'; why := 'overlaps time already recorded'; end;
  end if;
  insert into clock_punches(company_id, branch_id, user_id, staff_no, at, direction, external_id, result, problem) values (p_company, b.id, u, p_staff, p_at, p_dir, p_ext, r, why);
  return query select r, why;
end $$;
create or replace function public.punch_resolve(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin update clock_punches set resolved = true where id = p_id and result = 'problem' and app.has_perm(company_id, 'people', 'edit', null, null, branch_id); if not found then raise exception 'you can''t change that' using errcode = '42501'; end if; end $$;
create or replace function public.set_staff_number(p_company uuid, p_user uuid, p_no text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not app.has_perm(p_company, 'people', 'edit') then raise exception 'you can''t set staff numbers' using errcode = '42501'; end if;
  if trim(coalesce(p_no, '')) = '' then delete from staff_numbers where company_id = p_company and user_id = p_user; return; end if;
  if trim(p_no) !~ '^[A-Za-z0-9-]{1,20}$' then raise exception 'a staff number is up to 20 letters, digits or dashes'; end if;
  insert into staff_numbers values (p_company, p_user, trim(p_no)) on conflict (company_id, user_id) do update set staff_no = excluded.staff_no;
exception when unique_violation then raise exception 'someone else already has that staff number';
end $$;

create or replace function app.need_pay(p_company uuid) returns void language plpgsql stable security definer set search_path = public as $$ begin if not app.sees_pay(p_company) then raise exception 'you can''t work with pay' using errcode = '42501'; end if; end $$;
create or replace function public.pay_settings_save(p_company uuid, p_after int, p_mult numeric, p_leave int) returns void language plpgsql security definer set search_path = public as $$
begin perform app.need_pay(p_company); insert into pay_settings values (p_company, p_after, p_mult, p_leave) on conflict (company_id) do update set overtime_after_minutes = excluded.overtime_after_minutes, overtime_multiplier = excluded.overtime_multiplier, leave_minutes_per_day = excluded.leave_minutes_per_day; end $$;
create or replace function public.pay_rate_set(p_company uuid, p_user uuid, p_kind text, p_rate bigint, p_from date) returns void language plpgsql security definer set search_path = public as $$
begin
  perform app.need_pay(p_company); if p_user = auth.uid() and not app.sole_member(p_company) then raise exception 'someone else must set your own pay'; end if;
  if exists (select 1 from pay_runs r where r.company_id = p_company and r.status in ('approved','paid') and r.to_date >= p_from) then raise exception 'that date is inside a pay run already approved. Choose a later date, and use an adjustment for back pay'; end if;
  insert into pay_rates(company_id, user_id, kind, rate_minor, effective_from, created_by) values (p_company, p_user, p_kind, case when p_kind = 'none' then 0 else p_rate end, p_from, auth.uid())
    on conflict (company_id, user_id, effective_from) do update set kind = excluded.kind, rate_minor = excluded.rate_minor, created_by = excluded.created_by;
end $$;

create or replace function app.pay_build(p_run uuid) returns void language plpgsql security definer set search_path = public as $$
declare r pay_runs; ot int; mult numeric; lv int;
begin
  select * into r from pay_runs where id = p_run and status = 'draft' for update; if r.id is null then raise exception 'only a draft can be calculated'; end if;
  select overtime_after_minutes, overtime_multiplier, leave_minutes_per_day into ot, mult, lv from pay_settings where company_id = r.company_id; ot := coalesce(ot, 2400); mult := coalesce(mult, 1.5); lv := coalesce(lv, 0);
  delete from pay_lines where run_id = p_run;
  insert into pay_lines(company_id, run_id, user_id, regular_minutes, overtime_minutes, leave_minutes, unpriced_minutes, hourly_minor, overtime_minor, leave_minor, salary_minor, adjust_minor)
  with worked as (    -- weekly running totals count time already paid first, so late approvals still get exactly the overtime they caused
    select t.user_id, t.work_day, t.minutes, t.pay_run_id, sum(t.minutes) over (partition by t.user_id, date_trunc('week', t.work_day) order by (t.pay_run_id is null), t.clock_in, t.id) upto from time_entries t where t.company_id = r.company_id and t.status = 'approved'
  ), split as (select w.user_id, w.work_day, w.minutes, greatest(0, upto - ot) - greatest(0, upto - w.minutes - ot) extra from worked w where w.pay_run_id is null and w.work_day <= r.to_date),
  parts as (
    select s.user_id, s.minutes - s.extra reg, s.extra, 0 leave, case when p.kind is null or p.kind = 'none' then s.minutes else 0 end unpriced,
           case when p.kind = 'hourly' then (s.minutes - s.extra) * p.rate_minor / 60.0 else 0 end h, case when p.kind = 'hourly' then s.extra * p.rate_minor * mult / 60.0 else 0 end o, 0::numeric l, 0::numeric sal, 0::numeric adj
      from split s left join lateral (select kind, rate_minor from pay_rates x where x.company_id = r.company_id and x.user_id = s.user_id and x.effective_from <= s.work_day order by effective_from desc limit 1) p on true
    union all
    select m.user_id, 0, 0, case when p.kind = 'hourly' and off.yes then lv else 0 end, 0, 0, 0, case when p.kind = 'hourly' and off.yes then lv * p.rate_minor / 60.0 else 0 end,
           case when p.kind = 'monthly' then p.rate_minor::numeric / extract(day from date_trunc('month', d) + interval '1 month - 1 day') else 0 end, 0
      from memberships m cross join generate_series(r.from_date::timestamp, r.to_date::timestamp, '1 day') d
      join lateral (select kind, rate_minor from pay_rates x where x.company_id = r.company_id and x.user_id = m.user_id and x.effective_from <= d::date order by effective_from desc limit 1) p on true
      cross join lateral (select extract(isodow from d) < 6 and exists (select 1 from leave_requests q where q.company_id = r.company_id and q.user_id = m.user_id and q.status = 'approved' and q.kind = 'annual' and d::date between q.from_date and q.to_date) yes) off
     where m.company_id = r.company_id and m.status = 'active' and m.external_kind is null and (p.kind = 'monthly' or (p.kind = 'hourly' and off.yes and lv > 0))
    union all select a.user_id, 0, 0, 0, 0, 0, 0, 0, 0, a.amount_minor from pay_adjustments a where a.run_id = p_run
  )
  select r.company_id, p_run, user_id, sum(reg), sum(extra), sum(leave), sum(unpriced), round(sum(h)), round(sum(o)), round(sum(l)), round(sum(sal)), round(sum(adj)) from parts group by user_id;
end $$;
create or replace function public.pay_run_create(p_company uuid, p_from date, p_to date) returns uuid language plpgsql security definer set search_path = public as $$
declare i uuid;
begin
  perform app.need_pay(p_company); insert into pay_runs(company_id, number, from_date, to_date, created_by) values (p_company, app.next_number(p_company, 'pay', 'PAY'), p_from, p_to, auth.uid()) returning id into i; perform app.pay_build(i); return i;
exception when exclusion_violation then raise exception 'another pay run already covers some of those days';
end $$;
create or replace function app.my_run(p_run uuid) returns pay_runs language plpgsql security definer set search_path = public as $$ declare r pay_runs; begin select * into r from pay_runs where id = p_run for update; if r.id is null or not app.sees_pay(r.company_id) then raise exception 'you can''t work with pay' using errcode = '42501'; end if; return r; end $$;
create or replace function public.pay_run_recalc(p_run uuid) returns void language plpgsql security definer set search_path = public as $$ begin perform app.my_run(p_run); perform app.pay_build(p_run); end $$;
create or replace function public.pay_adjust(p_run uuid, p_user uuid, p_label text, p_amount bigint) returns void language plpgsql security definer set search_path = public as $$
declare r pay_runs := app.my_run(p_run);
begin if r.status <> 'draft' then raise exception 'only a draft can be changed'; end if; if p_user = auth.uid() and not app.sole_member(r.company_id) then raise exception 'someone else must adjust your own pay'; end if;
  insert into pay_adjustments(company_id, run_id, user_id, label, amount_minor, created_by) values (r.company_id, p_run, p_user, trim(p_label), p_amount, auth.uid()); perform app.pay_build(p_run); end $$;
create or replace function public.pay_unadjust(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare a pay_adjustments; r pay_runs; begin select * into a from pay_adjustments where id = p_id; r := app.my_run(a.run_id); if r.status <> 'draft' then raise exception 'only a draft can be changed'; end if; delete from pay_adjustments where id = p_id; perform app.pay_build(a.run_id); end $$;
create or replace function public.pay_run_approve(p_run uuid, p_expected bigint) returns void language plpgsql security definer set search_path = public as $$
declare r pay_runs := app.my_run(p_run); n int; total bigint;
begin
  if r.status <> 'draft' then raise exception 'only a draft can be approved'; end if;
  if not app.has_perm(r.company_id, 'people', 'approve') then raise exception 'you can''t approve pay' using errcode = '42501'; end if;
  if r.created_by = auth.uid() and not app.sole_member(r.company_id) then raise exception 'someone else must approve a pay run you started'; end if;
  if r.to_date >= current_date then raise exception 'the period hasn''t finished yet'; end if;
  select count(*) into n from time_entries where company_id = r.company_id and work_day <= r.to_date and pay_run_id is null and status in ('open','pending'); if n > 0 then raise exception '% time entries up to that date still need a decision', n; end if;
  perform app.pay_build(p_run);
  select count(*) into n from pay_lines where run_id = p_run and unpriced_minutes > 0; if n > 0 then raise exception '% people have time but no pay rate for it', n; end if;
  if exists (select 1 from pay_lines where run_id = p_run and gross_minor < 0) then raise exception 'someone''s pay is below zero'; end if;
  select sum(gross_minor) into total from pay_lines where run_id = p_run; if total is null then raise exception 'there is nobody to pay in this run'; end if;
  if total is distinct from p_expected then raise exception 'the figures have changed since you opened this. Recalculate and check them again'; end if;
  update time_entries set pay_run_id = p_run where company_id = r.company_id and status = 'approved' and pay_run_id is null and work_day <= r.to_date;
  update pay_runs set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_run;
end $$;
create or replace function public.pay_run_paid(p_run uuid) returns void language plpgsql security definer set search_path = public as $$
declare r pay_runs := app.my_run(p_run); begin if r.status <> 'approved' then raise exception 'approve the run first'; end if; if not app.has_perm(r.company_id, 'people', 'pay') then raise exception 'you can''t mark pay as paid' using errcode = '42501'; end if; update pay_runs set status = 'paid', paid_at = now() where id = p_run; end $$;
create or replace function public.pay_run_cancel(p_run uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare r pay_runs := app.my_run(p_run);
begin if r.status not in ('draft','approved') then raise exception 'a paid run can''t be cancelled'; end if; if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why it''s cancelled'; end if;
  if r.status = 'approved' and not app.has_perm(r.company_id, 'people', 'approve') then raise exception 'you can''t cancel approved pay' using errcode = '42501'; end if;
  update time_entries set pay_run_id = null where pay_run_id = p_run; update pay_runs set status = 'cancelled', cancel_reason = trim(p_reason) where id = p_run; end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('work_branches','clock_in','clock_out','time_fix','time_decide','punch_resolve','set_staff_number','pay_settings_save','pay_rate_set','pay_run_create','pay_run_recalc','pay_adjust','pay_unadjust','pay_run_approve','pay_run_paid','pay_run_cancel') loop
    execute format('revoke all on function %s from public', f.sig); execute format('grant execute on function %s to authenticated', f.sig); end loop;
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname in ('device_punch','pay_build','my_run') loop execute format('revoke all on function %s from public, authenticated', f.sig); end loop; end $$;
