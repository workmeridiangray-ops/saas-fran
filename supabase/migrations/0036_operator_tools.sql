-- Running the platform: add-ons, discount codes, itemised invoices, help requests with time-limited read-only access,
-- demo requests, product updates and service notices.

-- Itemised invoices -------------------------------------------------------------------------------------------------
alter table public.platform_invoices add column lines jsonb not null default '[]';
alter table public.retained_invoices add column lines jsonb not null default '[]';

create table public.addons (
  id uuid primary key default gen_random_uuid(), name text not null check (length(trim(name)) between 2 and 80),
  monthly_price_minor bigint not null check (monthly_price_minor >= 0), currency text not null default 'USD',
  extra_branches int not null default 0 check (extra_branches >= 0), extra_users int not null default 0 check (extra_users >= 0), extra_storage_mb int not null default 0 check (extra_storage_mb >= 0),
  on_sale boolean not null default true, created_at timestamptz not null default now(), check (extra_branches + extra_users + extra_storage_mb > 0));
create table public.company_addons (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, addon_id uuid not null references public.addons(id),
  qty int not null check (qty between 1 and 50), price_minor bigint not null check (price_minor >= 0), added_by uuid not null, added_at timestamptz not null default now(),
  charged_from timestamptz not null, prorated boolean not null default false, ends_at timestamptz);
create index on public.company_addons (company_id);
create table public.coupons (
  id uuid primary key default gen_random_uuid(), code citext not null unique check (code ~ '^[A-Za-z0-9-]{4,30}$'), percent int check (percent between 1 and 100), amount_minor bigint check (amount_minor > 0),
  months int check (months between 1 and 36), valid_until date, max_uses int check (max_uses > 0), active boolean not null default true, created_at timestamptz not null default now(), check ((percent is null) <> (amount_minor is null)));
create table public.coupon_uses (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, coupon_id uuid not null references public.coupons(id), code text not null,
  percent int, amount_minor bigint, months_left int, used_by uuid not null, used_at timestamptz not null default now(), unique (company_id, coupon_id));
alter table public.addons enable row level security; alter table public.company_addons enable row level security; alter table public.coupons enable row level security; alter table public.coupon_uses enable row level security;
create policy addons_sel on public.addons for select using (auth.uid() is not null);
create policy company_addons_sel on public.company_addons for select using (app.has_perm(company_id, 'billing', 'view') or app.support_can_read(company_id));
create policy coupon_uses_sel on public.coupon_uses for select using (app.has_perm(company_id, 'billing', 'view') or app.support_can_read(company_id));

-- Every limit in the app is read through this function, so add-ons raise all of them in one place.
create or replace function app.current_plan(p_company uuid) returns plan_versions language sql stable security definer set search_path = public as $$
  select v.plan_id, v.version, v.monthly_price_minor, v.currency, (v.max_branches + x.b)::int, (v.max_users + x.u)::int, (v.storage_mb + x.s)::int, v.modules, v.created_at
    from subscriptions s join plan_versions v on v.plan_id = s.plan_id and v.version = s.plan_version
    cross join lateral (select coalesce(sum(c.qty * a.extra_branches), 0) b, coalesce(sum(c.qty * a.extra_users), 0) u, coalesce(sum(c.qty * a.extra_storage_mb), 0) s
      from company_addons c join addons a on a.id = c.addon_id where c.company_id = p_company and (c.ends_at is null or c.ends_at > now())) x
   where s.company_id = p_company
$$;

-- What the next invoice will hold. The renewal job and the preview on the billing page both use it, so they can't disagree.
create or replace function app.invoice_lines(p_company uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s subscriptions; v plan_versions; out jsonb; a record; total bigint; u coupon_uses; off bigint; part bigint;
begin
  select * into s from subscriptions where company_id = p_company; if s.id is null then return '[]'; end if;
  select * into v from plan_versions where plan_id = coalesce(s.pending_plan_id, s.plan_id) and version = coalesce(s.pending_plan_version, s.plan_version);
  out := jsonb_build_array(jsonb_build_object('kind', 'plan', 'name', (select name from plans where id = v.plan_id), 'qty', 1, 'amount', v.monthly_price_minor)); total := v.monthly_price_minor;
  for a in select c.*, d.name from company_addons c join addons d on d.id = c.addon_id where c.company_id = p_company order by c.added_at loop
    -- Added part-way through a month: the days left in that month are charged once.
    if not a.prorated and a.charged_from < s.current_period_end and s.current_period_end > s.period_start then
      part := round(a.qty * a.price_minor * least(1, extract(epoch from s.current_period_end - a.charged_from) / extract(epoch from s.current_period_end - s.period_start)));
      if part > 0 then out := out || jsonb_build_object('kind', 'part', 'name', a.name, 'qty', a.qty, 'amount', part); total := total + part; end if;
    end if;
    if a.charged_from <= s.current_period_end and (a.ends_at is null or a.ends_at > s.current_period_end) then
      out := out || jsonb_build_object('kind', 'addon', 'name', a.name, 'qty', a.qty, 'amount', a.qty * a.price_minor); total := total + a.qty * a.price_minor;
    end if;
  end loop;
  select * into u from coupon_uses where company_id = p_company and (months_left is null or months_left > 0) order by used_at limit 1;
  if u.id is not null then off := least(total, coalesce(u.amount_minor, round(total * u.percent / 100.0)::bigint));
    if off > 0 then out := out || jsonb_build_object('kind', 'discount', 'name', u.code, 'qty', 1, 'amount', -off); end if; end if;
  return out;
end $$;
create or replace function public.next_invoice(p_company uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin if not (app.has_perm(p_company, 'billing', 'view') or app.support_can_read(p_company)) then raise exception 'you cannot see billing' using errcode = '42501'; end if; return app.invoice_lines(p_company); end $$;

create or replace function app.run_renewals(p_now timestamptz default now()) returns int language plpgsql security definer set search_path = public as $$
declare s record; n int := 0; inv record; li jsonb; total bigint; iid uuid; cur text;
begin
  -- Sample workspaces are never invoiced: they end with their trial.
  update companies c set status = 'closing', closing_at = p_now from subscriptions x where x.company_id = c.id and c.is_sample_data and x.current_period_end <= p_now and c.status not in ('closing','closed');
  for s in select x.* from subscriptions x join companies c on c.id = x.company_id where not c.is_sample_data and x.current_period_end <= p_now and x.status in ('trialing','active') loop
    li := app.invoice_lines(s.company_id); select sum((l->>'amount')::bigint) into total from jsonb_array_elements(li) l;
    if s.pending_plan_id is not null then
      update subscriptions set plan_id = pending_plan_id, plan_version = pending_plan_version, pending_plan_id = null, pending_plan_version = null where id = s.id;
      s.plan_id := s.pending_plan_id; s.plan_version := s.pending_plan_version;
    end if;
    select currency into cur from plan_versions where plan_id = s.plan_id and version = s.plan_version;
    insert into platform_invoices(company_id, subscription_id, number, plan_id, plan_version, amount_minor, currency, period_start, period_end, due_at, lines)
    values (s.company_id, s.id, app.next_number_system(s.company_id, 'saas_invoice', 'INV'), s.plan_id, s.plan_version, total, cur,
            s.current_period_end, s.current_period_end + interval '1 month', s.current_period_end + interval '3 days', li)
    on conflict (subscription_id, period_start) do nothing returning id into iid;
    if iid is not null then
      update company_addons set prorated = true where company_id = s.company_id and charged_from <= s.current_period_end and not prorated;
      if exists (select 1 from jsonb_array_elements(li) l where l->>'kind' = 'discount') then
        update coupon_uses set months_left = months_left - 1 where id = (select id from coupon_uses where company_id = s.company_id and (months_left is null or months_left > 0) order by used_at limit 1); end if;
    end if;
    if s.status = 'active' then
      update subscriptions set period_start = current_period_end, current_period_end = current_period_end + interval '1 month' where id = s.id;
    else
      update subscriptions set status = 'past_due' where id = s.id;  -- trial over: awaiting first payment
    end if;
    if iid is not null and total = 0 then perform app.mark_invoice_paid(iid, p_now); end if;   -- a full discount leaves nothing to collect
    n := n + 1;
  end loop;
  for inv in select distinct company_id, min(due_at) as first_due from platform_invoices where status = 'open' and due_at < p_now group by company_id loop
    update companies set status = case when inv.first_due + interval '7 days' < p_now then 'suspended' else 'past_due' end
    where id = inv.company_id and status in ('trial','active','past_due','suspended');
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.add_addon(p_company uuid, p_addon uuid, p_qty int) returns uuid language plpgsql security definer set search_path = public as $$
declare a addons; s subscriptions; v uuid;
begin
  if not app.has_perm(p_company, 'billing', 'configure') then raise exception 'you cannot change the plan' using errcode = '42501'; end if;
  if (select status from companies where id = p_company) not in ('trial','active') then raise exception 'pay the open invoice before adding anything'; end if;
  select * into a from addons where id = p_addon; if a.id is null or not a.on_sale then raise exception 'that add-on is no longer sold'; end if;
  select * into s from subscriptions where company_id = p_company for update;
  if coalesce(p_qty, 0) < 1 or p_qty + coalesce((select sum(qty) from company_addons where company_id = p_company and addon_id = p_addon and ends_at is null), 0) > 50 then raise exception 'choose between 1 and 50'; end if;
  insert into company_addons(company_id, addon_id, qty, price_minor, added_by, charged_from) values (p_company, a.id, p_qty, a.monthly_price_minor, auth.uid(), case when s.status = 'trialing' then s.current_period_end else now() end) returning id into v;
  return v;
end $$;
create or replace function public.remove_addon(p_id uuid) returns timestamptz language plpgsql security definer set search_path = public as $$
declare c company_addons; s subscriptions; e timestamptz;
begin
  select * into c from company_addons where id = p_id for update;
  if c.id is null or not app.has_perm(c.company_id, 'billing', 'configure') then raise exception 'you cannot change the plan' using errcode = '42501'; end if;
  if c.ends_at is not null then raise exception 'that add-on is already ending'; end if;
  select * into s from subscriptions where company_id = c.company_id; e := case when s.status = 'trialing' then now() else greatest(now(), s.current_period_end) end;
  if s.status = 'trialing' then delete from company_addons where id = c.id; else update company_addons set ends_at = e where id = c.id; end if;   -- nothing was charged during a trial
  return e;
end $$;
create or replace function public.redeem_coupon(p_company uuid, p_code text) returns void language plpgsql security definer set search_path = public as $$
declare k coupons;
begin
  if not app.has_perm(p_company, 'billing', 'configure') then raise exception 'you cannot change the plan' using errcode = '42501'; end if;
  select * into k from coupons where code = trim(p_code)::citext for update;
  if k.id is null or not k.active or (k.valid_until is not null and k.valid_until < current_date) or (k.max_uses is not null and (select count(*) from coupon_uses where coupon_id = k.id) >= k.max_uses) then raise exception 'that code isn''t valid'; end if;
  if exists (select 1 from coupon_uses where company_id = p_company and coupon_id = k.id) then raise exception 'you have already used that code'; end if;
  if exists (select 1 from coupon_uses where company_id = p_company and (months_left is null or months_left > 0)) then raise exception 'you already have a discount running'; end if;
  insert into coupon_uses(company_id, coupon_id, code, percent, amount_minor, months_left, used_by) values (p_company, k.id, upper(k.code::text), k.percent, k.amount_minor, k.months, auth.uid());
end $$;

-- Help from the people who run the platform ---------------------------------------------------------------------------
create table public.support_requests (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, number bigint generated always as identity,
  category text not null check (category in ('question','problem','billing','idea')), subject text not null check (length(trim(subject)) between 3 and 150),
  status text not null default 'open' check (status in ('open','waiting','solved')), created_by uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (id, company_id));
create table public.support_messages (
  id uuid primary key default gen_random_uuid(), company_id uuid not null, request_id uuid not null, author_id uuid not null, from_staff boolean not null default false,
  body text not null check (length(trim(body)) between 2 and 5000), created_at timestamptz not null default now(), foreign key (request_id, company_id) references public.support_requests(id, company_id) on delete cascade);
create index on public.support_messages (request_id); create index on public.support_requests (status, updated_at);
create table public.support_access_requests (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, staff_user_id uuid not null references public.platform_staff(user_id), request_id uuid references public.support_requests(id) on delete cascade,
  reason text not null check (length(trim(reason)) between 5 and 500), hours int not null check (hours between 1 and 72), status text not null default 'pending' check (status in ('pending','approved','declined')), decided_by uuid, decided_at timestamptz, created_at timestamptz not null default now());
create unique index on public.support_access_requests (company_id, staff_user_id) where status = 'pending';
-- "Expires in the future" can only be true when a row is written, so the old check would refuse later updates and restores.
alter table public.support_access_grants drop constraint support_access_grants_expires_at_check, add constraint support_access_grants_expires_at_check check (expires_at > created_at);
alter table public.support_access_grants add column ended_at timestamptz, add column last_opened_at timestamptz;
alter table public.support_requests enable row level security; alter table public.support_messages enable row level security; alter table public.support_access_requests enable row level security;
create or replace function app.is_staff_member(p_company uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where company_id = p_company and user_id = auth.uid() and status = 'active' and external_kind is null) $$;
create policy support_requests_sel on public.support_requests for select using (app.is_staff_member(company_id) and (created_by = auth.uid() or app.has_perm(company_id, 'organisation', 'configure')));
create policy support_messages_sel on public.support_messages for select using (exists (select 1 from public.support_requests r where r.id = request_id));
create policy support_access_requests_sel on public.support_access_requests for select using (app.has_perm(company_id, 'users', 'configure') or staff_user_id = auth.uid());
drop policy support_grants_insert on public.support_access_grants;   -- access now always starts with a request that states a reason

create or replace function app.support_can_read(p_company uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from support_access_grants g join platform_staff p on p.user_id = g.staff_user_id where g.company_id = p_company and g.staff_user_id = auth.uid() and g.expires_at > now() and g.ended_at is null)
$$;
create or replace function public.open_support_request(p_company uuid, p_category text, p_subject text, p_body text) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not app.is_staff_member(p_company) then raise exception 'you cannot ask for help here' using errcode = '42501'; end if;
  if (select count(*) from support_requests where company_id = p_company and created_by = auth.uid() and created_at > now() - interval '1 hour') >= 10 then raise exception 'you have sent several requests already; add to one of those'; end if;
  insert into support_requests(company_id, category, subject, created_by) values (p_company, p_category, trim(p_subject), auth.uid()) returning id into v;
  insert into support_messages(company_id, request_id, author_id, body) values (p_company, v, auth.uid(), trim(p_body)); return v;
end $$;
create or replace function public.reply_support_request(p_id uuid, p_body text, p_solved boolean) returns void language plpgsql security definer set search_path = public as $$
declare r support_requests;
begin
  select * into r from support_requests where id = p_id for update;
  if r.id is null or not app.is_staff_member(r.company_id) or not (r.created_by = auth.uid() or app.has_perm(r.company_id, 'organisation', 'configure')) then raise exception 'you cannot answer this request' using errcode = '42501'; end if;
  if length(trim(coalesce(p_body, ''))) > 0 then insert into support_messages(company_id, request_id, author_id, body) values (r.company_id, r.id, auth.uid(), trim(p_body));
  elsif not p_solved then raise exception 'write a message'; end if;
  update support_requests set status = case when p_solved then 'solved' else 'open' end, updated_at = now() where id = r.id;
end $$;
create or replace function public.decide_support_access(p_id uuid, p_allow boolean) returns void language plpgsql security definer set search_path = public as $$
declare r support_access_requests;
begin
  select * into r from support_access_requests where id = p_id for update;
  if r.id is null or not app.has_perm(r.company_id, 'users', 'configure') then raise exception 'you cannot decide who sees this workspace' using errcode = '42501'; end if;
  if r.status <> 'pending' then raise exception 'that request was already answered'; end if;
  if r.staff_user_id = auth.uid() then raise exception 'someone else has to allow this'; end if;
  update support_access_requests set status = case when p_allow then 'approved' else 'declined' end, decided_by = auth.uid(), decided_at = now() where id = r.id;
  if p_allow then insert into support_access_grants(company_id, staff_user_id, granted_by, reason, expires_at) values (r.company_id, r.staff_user_id, auth.uid(), r.reason, now() + make_interval(hours => r.hours)); end if;
end $$;
create or replace function public.end_support_access(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare g support_access_grants;
begin
  select * into g from support_access_grants where id = p_id for update;
  if g.id is null or not (app.has_perm(g.company_id, 'users', 'configure') or g.staff_user_id = auth.uid()) then raise exception 'you cannot decide who sees this workspace' using errcode = '42501'; end if;
  update support_access_grants set ended_at = coalesce(ended_at, now()) where id = g.id;
end $$;

-- Public pages: nobody reads these tables directly, the app shows what is published -------------------------------------
create table public.demo_requests (id uuid primary key default gen_random_uuid(), name text not null, email citext not null, company text not null, branches text not null default '', message text not null default '',
  status text not null default 'new' check (status in ('new','contacted','done')), note text not null default '', created_at timestamptz not null default now());
create table public.product_updates (id uuid primary key default gen_random_uuid(), title text not null, body text not null, title_es text, body_es text, published_at timestamptz not null default now(), created_by uuid not null);
create table public.service_notices (id uuid primary key default gen_random_uuid(), title text not null, impact text not null check (impact in ('planned','slow','down')), starts_at timestamptz not null default now(), resolved_at timestamptz, created_by uuid not null, created_at timestamptz not null default now());
create table public.service_notice_updates (id uuid primary key default gen_random_uuid(), notice_id uuid not null references public.service_notices(id) on delete cascade, body text not null, created_at timestamptz not null default now());
alter table public.demo_requests enable row level security; alter table public.product_updates enable row level security; alter table public.service_notices enable row level security; alter table public.service_notice_updates enable row level security;

grant select on public.addons, public.company_addons, public.coupon_uses, public.support_requests, public.support_messages, public.support_access_requests to authenticated;
revoke insert, update on public.support_access_grants from authenticated; grant execute on function app.is_staff_member(uuid) to authenticated;
do $$ declare t text; f text; begin
  foreach t in array array['company_addons','coupon_uses','support_requests','support_access_requests'] loop execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function app.audit()', t); end loop;
  foreach f in array array['next_invoice(uuid)','add_addon(uuid,uuid,int)','remove_addon(uuid)','redeem_coupon(uuid,text)','open_support_request(uuid,text,text,text)','reply_support_request(uuid,text,boolean)','decide_support_access(uuid,boolean)','end_support_access(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
revoke execute on function app.invoice_lines(uuid) from public, authenticated; revoke execute on function app.run_renewals(timestamptz) from public, authenticated;

-- Purge: invoice columns are named, so adding one can't shift them; sample workspaces go a day after they end.
create or replace function app.purge_closed_companies(p_retention_days int default 90) returns int language plpgsql security definer set search_path = public as $$
declare c record; n int := 0; t text; left_over text[]; blocked text[];
begin
  if p_retention_days < 30 then raise exception 'retention must be at least 30 days'; end if;
  perform set_config('app.purging', 'on', true);   -- lets append-only ledgers be deleted by this routine only
  for c in select id, name from companies where status = 'closing' and closing_at < now() - case when is_sample_data then interval '1 day' else make_interval(days => p_retention_days) end loop
    insert into retained_invoices(id, company_id, subscription_id, number, plan_id, plan_version, amount_minor, currency, period_start, period_end, status, due_at, paid_at, created_at, lines, company_name)
      select i.id, i.company_id, i.subscription_id, i.number, i.plan_id, i.plan_version, i.amount_minor, i.currency, i.period_start, i.period_end, i.status, i.due_at, i.paid_at, i.created_at, i.lines, c.name from platform_invoices i where i.company_id = c.id;
    select array_agg(k.relname::text order by k.oid desc) into left_over from pg_class k join pg_namespace s on s.oid = k.relnamespace join pg_attribute a on a.attrelid = k.oid and a.attname = 'company_id' and not a.attisdropped
     where s.nspname = 'public' and k.relkind = 'r' and k.relname not in ('audit_log', 'retained_invoices');   -- the audit log and our own invoices are deliberately kept
    while cardinality(left_over) > 0 loop
      blocked := '{}';
      foreach t in array left_over loop
        begin execute format('delete from public.%I where company_id = $1', t) using c.id;
        exception when foreign_key_violation then blocked := blocked || t; end;
      end loop;
      if cardinality(blocked) = cardinality(left_over) then raise exception 'company % could not be purged: % still refer to each other', c.id, blocked; end if;
      left_over := blocked;
    end loop;
    insert into audit_log(company_id, actor, table_name, op, row_id, changed_fields) values (c.id, null, 'companies', 'PURGE', c.id::text, '{retention}');
    delete from companies where id = c.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function app.purge_closed_companies(int) from public, authenticated;

-- Support, once allowed in, sees the same usage figures on the billing page.
create or replace function public.company_usage(p_company uuid) returns table (branches int, users int, pending_invites int, storage_bytes bigint) language sql stable security definer set search_path = public as $$
  select (select count(*)::int from branches b where b.company_id = p_company and b.status <> 'closed'), (select count(*)::int from memberships m where m.company_id = p_company and m.status in ('active','invited') and m.external_kind is null),
         (select count(*)::int from invitations i where i.company_id = p_company and i.status = 'pending' and i.expires_at > now() and i.external_kind is null), (select coalesce(sum(size_bytes), 0) from attachments a where a.company_id = p_company)
   where app.is_member(p_company) or app.support_can_read(p_company)
$$;
