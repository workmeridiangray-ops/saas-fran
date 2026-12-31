-- Marketing campaigns: the centre plans and approves, branches join, ask for changes, do the work with proof and report results.
-- Published plan versions never change, so the new modules arrive as a new version at the same price; current subscribers move to it.
do $$ declare v plan_versions; begin
  for v in select distinct on (plan_id) * from plan_versions where plan_id in ('growth','scale') order by plan_id, version desc loop
    insert into plan_versions(plan_id, version, monthly_price_minor, currency, max_branches, max_users, storage_mb, modules) values (v.plan_id, v.version + 1, v.monthly_price_minor, v.currency, v.max_branches, v.max_users, v.storage_mb, v.modules || '{marketing,industry,payroll}');
    update subscriptions set plan_version = v.version + 1 where plan_id = v.plan_id and plan_version = v.version;
    update subscriptions set pending_plan_version = v.version + 1 where pending_plan_id = v.plan_id and pending_plan_version = v.version;
  end loop; end $$;

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade, brand_id uuid,
  name text not null check (length(trim(name)) between 3 and 120), brief text not null default '' check (length(brief) <= 8000),
  starts_on date not null, ends_on date not null, budget_minor bigint check (budget_minor >= 0),
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 30),      -- [{id, text, proof}]
  status text not null default 'draft' check (status in ('draft','in_review','approved','closed')), review_note text,
  created_by uuid not null, approved_by uuid, approved_at timestamptz, created_at timestamptz not null default now(),
  unique (id, company_id), check (ends_on >= starts_on and ends_on - starts_on <= 366), foreign key (brand_id, company_id) references public.brands(id, company_id)
);
create table public.campaign_branches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null, campaign_id uuid not null, branch_id uuid not null, budget_minor bigint check (budget_minor >= 0),
  status text not null default 'invited' check (status in ('invited','accepted','declined')),
  change_request text check (length(change_request) <= 2000), change_status text not null default 'none' check (change_status in ('none','requested','approved','refused')), change_note text,
  done jsonb not null default '{}',                                                                     -- {step id: {by, at, note}}
  leads int check (leads >= 0), sales_minor bigint check (sales_minor >= 0), spend_minor bigint check (spend_minor >= 0), result_note text, results_at timestamptz,
  unique (id, company_id), unique (campaign_id, branch_id),
  foreign key (campaign_id, company_id) references public.campaigns(id, company_id) on delete cascade, foreign key (branch_id, company_id) references public.branches(id, company_id)
);
create table public.campaign_enquiries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null, campaign_id uuid not null, branch_id uuid, name text not null check (length(trim(name)) between 2 and 120), contact text not null check (length(trim(contact)) between 3 and 200), note text not null default '' check (length(note) <= 2000),
  status text not null default 'new' check (status in ('new','contacted','won','lost')), created_by uuid not null, created_at timestamptz not null default now(),
  unique (id, company_id), foreign key (campaign_id, company_id) references public.campaigns(id, company_id) on delete cascade, foreign key (branch_id, company_id) references public.branches(id, company_id)
);
select app.secure('campaign_branches', 'marketing', 'branch_id'); select app.secure('campaign_enquiries', 'marketing', 'branch_id');
alter table public.campaigns enable row level security;
-- Someone limited to certain branches sees a campaign once it's approved and one of their branches is in it.
create policy campaigns_sel on public.campaigns for select using (app.has_perm(company_id, 'marketing', 'view') or app.support_can_read(company_id) or (status in ('approved','closed') and exists (select 1 from campaign_branches b where b.campaign_id = campaigns.id)));
create policy campaigns_ins on public.campaigns for insert with check (created_by = auth.uid() and app.has_perm(company_id, 'marketing', 'create'));
create policy campaigns_upd on public.campaigns for update using (app.has_perm(company_id, 'marketing', 'edit')) with check (app.has_perm(company_id, 'marketing', 'edit'));
grant select, insert, update on public.campaigns, public.campaign_enquiries to authenticated; grant select, insert on public.campaign_branches to authenticated; revoke update on public.campaign_branches from authenticated;
create trigger audit_campaigns after insert or update or delete on public.campaigns for each row execute function app.audit();
create trigger audit_campaign_branches after insert or update or delete on public.campaign_branches for each row execute function app.audit();
create trigger audit_campaign_enquiries after insert or update or delete on public.campaign_enquiries for each row execute function app.audit();

create or replace function app.guard_campaign() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.status := 'draft'; new.approved_by := null; return new; end if;
  if old.status in ('approved','closed') and (new.name, new.brief, new.starts_on, new.ends_on, new.budget_minor, new.steps, new.brand_id) is distinct from (old.name, old.brief, old.starts_on, old.ends_on, old.budget_minor, old.steps, old.brand_id) then raise exception 'an approved campaign can''t be changed; branches are already working from it'; end if;
  if new.status = old.status then return new; end if;
  if not ((old.status, new.status) in (('draft','in_review'), ('in_review','draft'), ('in_review','approved'), ('approved','closed'))) then raise exception 'a % campaign can''t become %', old.status, new.status; end if;
  if new.status = 'in_review' and not exists (select 1 from campaign_branches where campaign_id = new.id) then raise exception 'choose the branches taking part first'; end if;
  if new.status = 'approved' then
    if not app.has_perm(new.company_id, 'marketing', 'approve') then raise exception 'you can''t approve campaigns' using errcode = '42501'; end if;
    if auth.uid() = new.created_by and not app.sole_member(new.company_id) then raise exception 'someone other than the person who wrote it must approve it'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
    insert into notifications(company_id, user_id, title, body, href) select distinct new.company_id, m.user_id, 'New campaign: ' || new.name, 'From ' || new.starts_on || ' to ' || new.ends_on, '/campaigns/' || new.id
      from campaign_branches b join memberships m on m.company_id = new.company_id and m.status = 'active' and b.branch_id = any (m.branch_ids) join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id and (r.grants @> '[{"resource":"marketing"}]' or r.grants @> '[{"resource":"*"}]') where b.campaign_id = new.id;
  end if;
  return new;
end $$;
create trigger guard_campaign before insert or update on public.campaigns for each row execute function app.guard_campaign();
create or replace function app.guard_campaign_branch() returns trigger language plpgsql security definer set search_path = public as $$
begin if (select status from campaigns where id = new.campaign_id) not in ('draft','in_review') then raise exception 'branches are set before a campaign is approved'; end if; new.status := 'invited'; new.change_status := 'none'; new.done := '{}'; return new; end $$;
create trigger guard_campaign_branch before insert on public.campaign_branches for each row execute function app.guard_campaign_branch();
create policy campaign_branches_del on public.campaign_branches for delete using (app.has_perm(company_id, 'marketing', 'edit') and (select status from campaigns c where c.id = campaign_id) = 'draft'); grant delete on public.campaign_branches to authenticated;

-- One row, checked: the caller may act for this branch and the campaign is running.
create or replace function app.campaign_for_branch(p_id uuid, p_action text default 'edit') returns campaign_branches language plpgsql security definer set search_path = public as $$
declare b campaign_branches;
begin
  select * into b from campaign_branches where id = p_id for update;
  if b.id is null or not app.has_perm(b.company_id, 'marketing', p_action, null, null, b.branch_id) then raise exception 'you can''t act for that branch' using errcode = '42501'; end if;
  if (select status from campaigns where id = b.campaign_id) <> 'approved' then raise exception 'this campaign isn''t running'; end if;
  return b;
end $$;
create or replace function public.campaign_respond(p_id uuid, p_accept boolean, p_change text) returns void language plpgsql security definer set search_path = public as $$
declare b campaign_branches := app.campaign_for_branch(p_id);
begin
  if b.results_at is not null then raise exception 'results are already in for this branch'; end if;
  update campaign_branches set status = case when p_accept then 'accepted' else 'declined' end, change_request = nullif(trim(coalesce(p_change, '')), ''), change_status = case when trim(coalesce(p_change, '')) <> '' then 'requested' else 'none' end, change_note = null where id = p_id;
  insert into notifications(company_id, user_id, title, body, href) select b.company_id, c.created_by, x.name || case when not p_accept then ' declined: ' when trim(coalesce(p_change, '')) <> '' then ' asked for a change: ' else ' joined: ' end || c.name, left(coalesce(p_change, ''), 300), '/campaigns/' || c.id from campaigns c, branches x where c.id = b.campaign_id and x.id = b.branch_id;
end $$;
create or replace function public.campaign_decide_change(p_id uuid, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare b campaign_branches := app.campaign_for_branch(p_id, 'approve');
begin
  if not app.has_perm(b.company_id, 'marketing', 'approve') then raise exception 'only the central team can approve changes' using errcode = '42501'; end if;      -- company-wide, not just this branch
  if b.change_status <> 'requested' then raise exception 'there is no change waiting'; end if;
  if not p_ok and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'say why the change is refused'; end if;
  update campaign_branches set change_status = case when p_ok then 'approved' else 'refused' end, change_note = nullif(trim(coalesce(p_note, '')), '') where id = p_id;
end $$;
create or replace function public.campaign_step(p_id uuid, p_step text, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare b campaign_branches := app.campaign_for_branch(p_id); s jsonb;
begin
  if b.status <> 'accepted' then raise exception 'accept the campaign first'; end if; if b.change_status = 'requested' then raise exception 'wait for a decision on the change you asked for'; end if;
  select x into s from campaigns c, jsonb_array_elements(c.steps) x where c.id = b.campaign_id and x ->> 'id' = p_step; if s is null then raise exception 'unknown step'; end if;
  if (s ->> 'proof')::boolean and not exists (select 1 from attachments a where a.subject_table = 'campaign_branches' and a.subject_id = b.id) then raise exception 'attach a photo or file as proof first'; end if;
  update campaign_branches set done = done || jsonb_build_object(p_step, jsonb_build_object('by', auth.uid(), 'at', now(), 'note', left(coalesce(p_note, ''), 500))) where id = p_id;
end $$;
create or replace function public.campaign_results(p_id uuid, p_leads int, p_sales bigint, p_spend bigint, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare b campaign_branches := app.campaign_for_branch(p_id); c campaigns;
begin
  select * into c from campaigns where id = b.campaign_id;
  if b.status <> 'accepted' then raise exception 'this branch isn''t taking part'; end if; if current_date < c.starts_on then raise exception 'the campaign hasn''t started yet'; end if;
  if exists (select 1 from jsonb_array_elements(c.steps) x where not b.done ? (x ->> 'id')) then raise exception 'finish every step before sending results'; end if;
  update campaign_branches set leads = p_leads, sales_minor = p_sales, spend_minor = p_spend, result_note = left(coalesce(p_note, ''), 2000), results_at = now() where id = p_id;
end $$;
do $$ declare f text; begin foreach f in array array['campaign_respond(uuid,boolean,text)','campaign_decide_change(uuid,boolean,text)','campaign_step(uuid,text,text)','campaign_results(uuid,int,bigint,bigint,text)'] loop execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop; end $$;

-- Files on campaigns (the asset library) and on a branch's part (proof). One list, kept in one place from now on.
create or replace function app.attachable() returns text[] language sql immutable as $$ select array['tasks','approval_requests','findings','corrective_actions','tickets','goods_receipts','requisitions','projects','project_items','applicants','agreements','supplier_invoices','quotes','quote_requests','campaigns','campaign_branches'] $$;
alter table public.attachments drop constraint attachments_subject_table_check; alter table public.attachments add constraint attachments_subject_table_check check (subject_table = any (app.attachable()));
create or replace function app.can_see_subject(p_table text, p_id uuid, p_company uuid) returns boolean language plpgsql stable security invoker set search_path = public as $$
declare ok boolean;
begin
  if not p_table = any (app.attachable()) then return false; end if;
  execute format('select exists (select 1 from public.%I where id = $1 and company_id = $2)', p_table) into ok using p_id, p_company; return ok;
end $$;

-- New companies: branch managers can take part in campaigns and use the company's own records.
do $$ declare d text := pg_get_functiondef('public.create_company(text,text,text,text,text,text,text)'::regprocedure); n text; begin
  n := replace(d, '{"resource":"reports","actions":["view","export"]},{"resource":"people","actions":["view","create","edit","approve"]}]', '{"resource":"reports","actions":["view","export"]},{"resource":"people","actions":["view","create","edit","approve"]},{"resource":"marketing","actions":["view","edit"]},{"resource":"records","actions":["view","create","edit"]}]');
  if n = d then raise exception 'create_company has changed: update this step'; end if; execute n; end $$;
