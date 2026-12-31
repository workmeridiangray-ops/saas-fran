-- Portal: delivery dates, supplier invoices matched to goods received, and quotes. Outside people still have no table access:
-- every action is one narrow function that checks the membership it acts through.
alter table public.purchase_orders add column expected_on date;

create table public.supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade, supplier_id uuid not null, po_id uuid not null,
  number text not null check (length(trim(number)) between 1 and 60), amount_minor bigint not null check (amount_minor > 0), invoice_date date not null, note text not null default '' check (length(note) <= 500),
  status text not null default 'submitted' check (status in ('submitted','approved','rejected','paid')),
  submitted_by uuid not null, decided_by uuid, decided_at timestamptz, decision_note text, paid_at timestamptz, created_at timestamptz not null default now(),
  unique (id, company_id), foreign key (supplier_id, company_id) references public.suppliers(id, company_id), foreign key (po_id, company_id) references public.purchase_orders(id, company_id),
  check (status <> 'rejected' or length(trim(coalesce(decision_note, ''))) >= 3)
);
create unique index supplier_invoices_number on public.supplier_invoices(company_id, supplier_id, lower(number)) where status <> 'rejected';     -- the same invoice can't be billed twice
create table public.quote_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid, number text not null,
  title text not null check (length(trim(title)) between 3 and 200), details text not null default '' check (length(details) <= 4000), needed_by date,
  status text not null default 'open' check (status in ('open','awarded','closed')), created_by uuid not null, created_at timestamptz not null default now(),
  unique (id, company_id), unique (company_id, number), foreign key (branch_id, company_id) references public.branches(id, company_id)
);
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null, request_id uuid not null, supplier_id uuid, contractor_id uuid,               -- one or the other was invited
  amount_minor bigint check (amount_minor > 0), lead_days int check (lead_days between 0 and 730), note text not null default '' check (length(note) <= 2000),
  status text not null default 'invited' check (status in ('invited','quoted','declined','accepted','not_chosen')), submitted_by uuid, submitted_at timestamptz, created_at timestamptz not null default now(),
  unique (id, company_id), check ((supplier_id is null) <> (contractor_id is null)), check (status not in ('quoted','accepted') or amount_minor is not null),
  foreign key (request_id, company_id) references public.quote_requests(id, company_id) on delete cascade,
  foreign key (supplier_id, company_id) references public.suppliers(id, company_id), foreign key (company_id, contractor_id) references public.memberships(company_id, user_id)
);
create unique index quotes_once on public.quotes(request_id, coalesce(supplier_id, contractor_id));
select app.secure('supplier_invoices', 'purchasing'); select app.secure('quote_requests', 'purchasing', 'branch_id'); select app.secure('quotes', 'purchasing');
grant select on public.supplier_invoices, public.quotes, public.quote_requests to authenticated; grant insert on public.quote_requests, public.quotes to authenticated;
create trigger audit_supplier_invoices after insert or update or delete on public.supplier_invoices for each row execute function app.audit();
create trigger audit_quote_requests after insert or update or delete on public.quote_requests for each row execute function app.audit();
create trigger audit_quotes after insert or update or delete on public.quotes for each row execute function app.audit();

-- What a buyer may pay for so far: goods actually accepted on the order, less invoices already approved.
create or replace function public.order_match(p_po uuid) returns table (received_minor bigint, approved_minor bigint) language sql stable security invoker set search_path = public as $$
  select coalesce((select round(sum(l.qty_received * l.unit_price_minor))::bigint from po_lines l where l.po_id = p_po), 0), coalesce((select sum(i.amount_minor)::bigint from supplier_invoices i where i.po_id = p_po and i.status in ('approved','paid')), 0)
$$;
grant execute on function public.order_match(uuid) to authenticated;

create or replace function public.decide_supplier_invoice(p_id uuid, p_to text, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare i supplier_invoices; po purchase_orders; m memberships; got bigint; used bigint;
begin
  select * into i from supplier_invoices where id = p_id for update; select * into po from purchase_orders where id = i.po_id for update;
  if i.id is null or not app.has_perm(i.company_id, 'purchasing', 'approve', null, null, po.branch_id) then raise exception 'you can''t decide this invoice' using errcode = '42501'; end if;
  if p_to = 'paid' then if i.status <> 'approved' then raise exception 'only an approved invoice can be marked paid'; end if;
  elsif p_to in ('approved','rejected') then if i.status <> 'submitted' then raise exception 'this invoice was already decided'; end if;
  else raise exception 'unknown decision'; end if;
  if p_to = 'approved' then
    select received_minor, approved_minor into got, used from order_match(i.po_id);
    if used + i.amount_minor > got then raise exception 'this would pay for more than has been received: goods accepted come to %, and % is already approved', to_char(got / 100.0, 'FM999G999G990D00'), to_char(used / 100.0, 'FM999G999G990D00'); end if;
    select * into m from memberships where company_id = i.company_id and user_id = auth.uid();
    if i.amount_minor > coalesce(m.approval_limit_minor, 0) then raise exception 'this is over your approval limit'; end if;
  end if;
  update supplier_invoices set status = p_to, decided_by = case when p_to = 'paid' then decided_by else auth.uid() end, decided_at = case when p_to = 'paid' then decided_at else now() end, decision_note = coalesce(nullif(trim(p_note), ''), decision_note), paid_at = case when p_to = 'paid' then now() end where id = p_id;
  insert into notifications(company_id, user_id, title, body, href) values (i.company_id, i.submitted_by, 'Invoice ' || i.number || ' ' || p_to, coalesce(p_note, ''), '/portal');
end $$;
grant execute on function public.decide_supplier_invoice(uuid, text, text) to authenticated;

create or replace function public.invite_quote(p_request uuid, p_supplier uuid, p_contractor uuid) returns void language plpgsql security definer set search_path = public as $$
declare r quote_requests;
begin
  select * into r from quote_requests where id = p_request for update;
  if r.id is null or not app.has_perm(r.company_id, 'purchasing', 'create', null, null, r.branch_id) then raise exception 'you can''t invite quotes here' using errcode = '42501'; end if;
  if r.status <> 'open' then raise exception 'this request is closed'; end if;
  if p_contractor is not null and not exists (select 1 from memberships where company_id = r.company_id and user_id = p_contractor and external_kind = 'contractor' and status = 'active') then raise exception 'that person isn''t a contractor here'; end if;
  insert into quotes(company_id, request_id, supplier_id, contractor_id) values (r.company_id, r.id, p_supplier, p_contractor) on conflict do nothing;
  insert into notifications(company_id, user_id, title, body, href) select r.company_id, m.user_id, 'Quote wanted: ' || r.title, coalesce('Needed by ' || r.needed_by, ''), '/portal' from memberships m
    where m.company_id = r.company_id and m.status = 'active' and (m.user_id = p_contractor or (p_supplier is not null and m.supplier_id = p_supplier and m.external_kind = 'supplier'));
end $$;
create or replace function public.decide_quote(p_request uuid, p_quote uuid) returns void language plpgsql security definer set search_path = public as $$   -- p_quote null: close without choosing
declare r quote_requests; w quotes;
begin
  select * into r from quote_requests where id = p_request for update;
  if r.id is null or not app.has_perm(r.company_id, 'purchasing', 'approve', null, null, r.branch_id) then raise exception 'you can''t decide quotes' using errcode = '42501'; end if;
  if r.status <> 'open' then raise exception 'this request is already closed'; end if;
  if p_quote is not null then select * into w from quotes where id = p_quote and request_id = r.id and status = 'quoted'; if w.id is null then raise exception 'choose one of the quotes received'; end if; update quotes set status = 'accepted' where id = w.id; end if;
  update quotes set status = 'not_chosen' where request_id = r.id and status in ('invited','quoted') and id is distinct from p_quote;
  update quote_requests set status = case when p_quote is null then 'closed' else 'awarded' end where id = r.id;
  insert into notifications(company_id, user_id, title, body, href) select r.company_id, m.user_id, case when q.id = p_quote then 'Your quote was accepted: ' else 'Quote request closed: ' end || r.title, '', '/portal' from quotes q
    join memberships m on m.company_id = q.company_id and m.status = 'active' and (m.user_id = q.contractor_id or (m.supplier_id = q.supplier_id and m.external_kind = 'supplier')) where q.request_id = r.id;
end $$;
grant execute on function public.invite_quote(uuid, uuid, uuid), public.decide_quote(uuid, uuid) to authenticated;
revoke update on public.supplier_invoices, public.quotes, public.quote_requests from authenticated;      -- decisions only through the functions above

-- ------------------------------------------------------------ the outside person's side
create or replace function app.portal_supplier(p_company uuid) returns uuid language sql stable security definer set search_path = public as $$
  select supplier_id from memberships m join companies c on c.id = m.company_id and c.status not in ('closed','suspended') where m.company_id = p_company and m.user_id = auth.uid() and m.status = 'active' and m.external_kind = 'supplier'
$$;
create or replace function app.portal_quote(p_quote uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from quotes q join memberships m on m.company_id = q.company_id and m.user_id = auth.uid() and m.status = 'active' where q.id = p_quote and ((m.external_kind = 'supplier' and m.supplier_id = q.supplier_id) or (m.external_kind = 'contractor' and q.contractor_id = m.user_id)))
$$;
drop function public.portal_orders();
create function public.portal_orders() returns table (id uuid, company_id uuid, company text, number text, branch text, status text, total_minor bigint, created_at timestamptz, acknowledged_at timestamptz, supplier_note text, expected_on date, billed_minor bigint)
language sql stable security definer set search_path = public as $$
  select po.id, po.company_id, c.name, po.number, b.name, po.status, po.total_minor, po.created_at, po.acknowledged_at, po.supplier_note, po.expected_on, coalesce((select sum(i.amount_minor)::bigint from supplier_invoices i where i.po_id = po.id and i.status <> 'rejected'), 0)
    from purchase_orders po
    join memberships m on m.supplier_id = po.supplier_id and m.company_id = po.company_id and m.user_id = auth.uid() and m.status = 'active' and m.external_kind = 'supplier'
    join companies c on c.id = po.company_id and c.status <> 'closed' join branches b on b.id = po.branch_id and b.company_id = po.company_id
   order by po.created_at desc
$$;
create or replace function public.portal_plan_delivery(p_po uuid, p_on date) returns void language plpgsql security definer set search_path = public as $$
declare o purchase_orders;
begin
  select * into o from purchase_orders where id = p_po for update;
  if o.id is null or o.supplier_id is distinct from app.portal_supplier(o.company_id) then raise exception 'that order isn''t yours'; end if;
  if o.status not in ('sent','partially_received') then raise exception 'that order is closed'; end if;
  if p_on is null or p_on < current_date or p_on > current_date + 730 then raise exception 'choose a delivery date from today on'; end if;
  update purchase_orders set expected_on = p_on where id = p_po;
  insert into notifications(company_id, user_id, title, body, href) values (o.company_id, o.created_by, 'Delivery planned: ' || o.number, 'Expected ' || p_on, '/purchasing/orders/' || o.id);
end $$;
create or replace function public.portal_submit_invoice(p_po uuid, p_number text, p_amount bigint, p_date date, p_note text) returns uuid language plpgsql security definer set search_path = public as $$
declare o purchase_orders; used bigint; r uuid;
begin
  select * into o from purchase_orders where id = p_po for update;
  if o.id is null or o.supplier_id is distinct from app.portal_supplier(o.company_id) then raise exception 'that order isn''t yours'; end if;
  if o.status = 'cancelled' then raise exception 'that order was cancelled'; end if;
  select coalesce(sum(amount_minor), 0) into used from supplier_invoices where po_id = p_po and status <> 'rejected';
  if used + p_amount > o.total_minor then raise exception 'that is more than the order: % of % is left to bill', to_char((o.total_minor - used) / 100.0, 'FM999G999G990D00'), to_char(o.total_minor / 100.0, 'FM999G999G990D00'); end if;
  insert into supplier_invoices(company_id, supplier_id, po_id, number, amount_minor, invoice_date, note, submitted_by) values (o.company_id, o.supplier_id, o.id, trim(p_number), p_amount, p_date, coalesce(p_note, ''), auth.uid()) returning id into r;
  insert into notifications(company_id, user_id, title, body, href) values (o.company_id, o.created_by, 'Supplier invoice ' || trim(p_number), o.number, '/purchasing/orders/' || o.id);
  return r;
end $$;
create or replace function public.portal_invoices() returns table (id uuid, po_id uuid, po_number text, number text, amount_minor bigint, invoice_date date, status text, decision_note text, paid_at timestamptz) language sql stable security definer set search_path = public as $$
  select i.id, i.po_id, o.number, i.number, i.amount_minor, i.invoice_date, i.status, i.decision_note, i.paid_at from supplier_invoices i join purchase_orders o on o.id = i.po_id where i.supplier_id = app.portal_supplier(i.company_id) order by i.created_at desc limit 200
$$;
create or replace function public.portal_quotes() returns table (id uuid, company_id uuid, number text, title text, details text, needed_by date, branch text, request_status text, status text, amount_minor bigint, lead_days int, note text) language sql stable security definer set search_path = public as $$
  select q.id, q.company_id, r.number, r.title, r.details, r.needed_by, b.name, r.status, q.status, q.amount_minor, q.lead_days, q.note from quotes q join quote_requests r on r.id = q.request_id left join branches b on b.id = r.branch_id where app.portal_quote(q.id) order by r.created_at desc limit 200
$$;
create or replace function public.portal_quote(p_quote uuid, p_amount bigint, p_lead int, p_note text) returns void language plpgsql security definer set search_path = public as $$   -- p_amount null: decline to quote
declare q quotes; r quote_requests;
begin
  select * into q from quotes where id = p_quote for update; select * into r from quote_requests where id = q.request_id;
  if q.id is null or not app.portal_quote(p_quote) then raise exception 'that request isn''t yours'; end if;
  if r.status <> 'open' then raise exception 'this request is closed'; end if;
  update quotes set amount_minor = p_amount, lead_days = p_lead, note = coalesce(p_note, ''), status = case when p_amount is null then 'declined' else 'quoted' end, submitted_by = auth.uid(), submitted_at = now() where id = p_quote;
  insert into notifications(company_id, user_id, title, body, href) values (r.company_id, r.created_by, case when p_amount is null then 'Declined to quote: ' else 'Quote received: ' end || r.title, '', '/purchasing/quotes/' || r.id);
end $$;

-- Files: outside people may add one to their own invoice or quote, and read back only what was added by them or their supplier.
alter table public.attachments drop constraint attachments_subject_table_check;
alter table public.attachments add constraint attachments_subject_table_check check (subject_table in ('tasks','approval_requests','findings','corrective_actions','tickets','goods_receipts','requisitions','projects','project_items','applicants','agreements','supplier_invoices','quotes','quote_requests'));
create or replace function app.can_see_subject(p_table text, p_id uuid, p_company uuid) returns boolean language plpgsql stable security invoker set search_path = public as $$
declare ok boolean;
begin
  if p_table not in ('tasks','approval_requests','findings','corrective_actions','tickets','goods_receipts','requisitions','projects','project_items','applicants','agreements','supplier_invoices','quotes','quote_requests') then return false; end if;
  execute format('select exists (select 1 from public.%I where id = $1 and company_id = $2)', p_table) into ok using p_id, p_company;
  return ok;
end $$;
create or replace function app.portal_subject(p_table text, p_id uuid) returns uuid language sql stable security definer set search_path = public as $$   -- the company, when this outside person may use the record
  select case p_table when 'supplier_invoices' then (select i.company_id from supplier_invoices i where i.id = p_id and i.supplier_id = app.portal_supplier(i.company_id))
    when 'quotes' then (select q.company_id from quotes q where q.id = p_id and app.portal_quote(q.id))
    when 'quote_requests' then (select q.company_id from quotes q where q.request_id = p_id and app.portal_quote(q.id) limit 1) end
$$;
create or replace function public.portal_attach(p_table text, p_id uuid, p_name text, p_type text, p_data bytea) returns void language plpgsql security definer set search_path = public as $$
declare c uuid := app.portal_subject(p_table, p_id);
begin
  if c is null or p_table = 'quote_requests' then raise exception 'you can''t add a file there' using errcode = '42501'; end if;
  if (select count(*) from attachments where subject_table = p_table and subject_id = p_id) >= 10 then raise exception 'ten files at most'; end if;
  insert into attachments(company_id, subject_table, subject_id, filename, content_type, size_bytes, data, uploaded_by) values (c, p_table, p_id, p_name, p_type, octet_length(p_data), p_data, auth.uid());
end $$;
create or replace function public.portal_files(p_table text, p_id uuid) returns table (id uuid, filename text) language sql stable security definer set search_path = public as $$
  select a.id, a.filename from attachments a where a.subject_table = p_table and a.subject_id = p_id and app.portal_subject(p_table, p_id) = a.company_id order by a.created_at
$$;
create or replace function public.portal_file(p_id uuid) returns table (filename text, content_type text, data bytea) language sql stable security definer set search_path = public as $$
  select a.filename, a.content_type, a.data from attachments a where a.id = p_id and app.portal_subject(a.subject_table, a.subject_id) = a.company_id
$$;
do $$ declare f text; begin foreach f in array array['portal_orders()','portal_plan_delivery(uuid,date)','portal_submit_invoice(uuid,text,bigint,date,text)','portal_invoices()','portal_quotes()','portal_quote(uuid,bigint,int,text)','portal_attach(text,uuid,text,text,bytea)','portal_files(text,uuid)','portal_file(uuid)','invite_quote(uuid,uuid,uuid)','decide_quote(uuid,uuid)','decide_supplier_invoice(uuid,text,text)'] loop
  execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop; end $$;

-- Outside people don't use up the plan's user allowance.
create or replace function app.enforce_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare pv plan_versions; used int; lim int;
begin
  if tg_argv[0] = 'users' and (to_jsonb(new) ->> 'external_kind') is not null then return new; end if;
  select * into pv from app.current_plan(new.company_id);
  if pv.plan_id is null then return new; end if;
  if tg_argv[0] = 'branches' then lim := pv.max_branches; select count(*) into used from branches where company_id = new.company_id and status <> 'closed';
  else lim := pv.max_users; select count(*) into used from memberships where company_id = new.company_id and status in ('active','invited') and external_kind is null; end if;
  if lim is not null and used >= lim then raise exception 'plan limit reached: your plan includes % %. Upgrade the plan to add more.', lim, tg_argv[0] using errcode = 'P0001', hint = 'plan_limit'; end if;
  return new;
end $$;
create or replace function public.company_usage(p_company uuid) returns table (branches int, users int, pending_invites int, storage_bytes bigint) language sql stable security definer set search_path = public as $$
  select (select count(*)::int from branches b where b.company_id = p_company and b.status <> 'closed'), (select count(*)::int from memberships m where m.company_id = p_company and m.status in ('active','invited') and m.external_kind is null),
         (select count(*)::int from invitations i where i.company_id = p_company and i.status = 'pending' and i.expires_at > now() and i.external_kind is null), (select coalesce(sum(size_bytes), 0) from attachments a where a.company_id = p_company)
   where app.is_member(p_company)
$$;
