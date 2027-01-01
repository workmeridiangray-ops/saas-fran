-- Credit notes and disputes on issued royalty statements, closing a month, returns to suppliers and supplier performance.

-- Credit notes: proposed by one person, issued by another (unless the company has one member). They reduce what is owed; the statement itself never changes.
create table public.credit_notes (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, statement_id uuid not null,
  number text, amount_minor bigint not null check (amount_minor > 0), reason text not null check (length(trim(reason)) between 3 and 500),
  status text not null default 'proposed' check (status in ('proposed','issued','declined')),
  proposed_by uuid not null, decided_by uuid, decided_at timestamptz, decision_note text not null default '', created_at timestamptz not null default now(),
  unique (id, company_id), unique (company_id, number), check ((status = 'issued') = (number is not null)),
  foreign key (statement_id, company_id) references public.statements(id, company_id));
create unique index credit_notes_one_waiting on public.credit_notes(statement_id) where status = 'proposed';
create table public.statement_disputes (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, statement_id uuid not null,
  reason text not null check (length(trim(reason)) between 3 and 1000), status text not null default 'open' check (status in ('open','upheld','rejected')),
  opened_by uuid not null, opened_at timestamptz not null default now(), resolution text not null default '', resolved_by uuid, resolved_at timestamptz,
  unique (id, company_id), check (status = 'open' or length(trim(resolution)) >= 3),
  foreign key (statement_id, company_id) references public.statements(id, company_id));
create unique index statement_disputes_one_open on public.statement_disputes(statement_id) where status = 'open';
do $$ declare t text; begin foreach t in array array['credit_notes','statement_disputes'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('create policy %I on public.%I for select using (exists (select 1 from public.statements s where s.id = statement_id and s.company_id = %I.company_id))', t || '_sel', t, t);
  execute format('grant select on public.%I to authenticated', t); end loop; end $$;

create or replace function app.statement_outstanding(p_statement uuid) returns bigint language sql stable security definer set search_path = public as $$
  select s.royalty_minor - coalesce((select sum(amount_minor) from payment_allocations where statement_id = s.id), 0)::bigint - coalesce((select sum(amount_minor) from credit_notes where statement_id = s.id and status = 'issued'), 0)::bigint
  from statements s where s.id = p_statement and app.is_member(s.company_id) $$;

create or replace function app.check_allocation() returns trigger language plpgsql security definer set search_path = public as $$
declare s statements; p partner_payments; owed bigint; used bigint;
begin
  select * into s from statements where id = new.statement_id and company_id = new.company_id for update;
  select * into p from partner_payments where id = new.payment_id and company_id = new.company_id for update;
  if s.status <> 'issued' then raise exception 'payments can only be applied to issued statements'; end if;
  if s.partner_id <> p.partner_id then raise exception 'payment and statement belong to different partners'; end if;
  select s.royalty_minor - coalesce((select sum(amount_minor) from payment_allocations where statement_id = s.id), 0) - coalesce((select sum(amount_minor) from credit_notes where statement_id = s.id and status = 'issued'), 0) into owed;
  if new.amount_minor > owed then raise exception 'that is more than the % still owed on this statement', owed; end if;
  select coalesce(sum(amount_minor), 0) into used from payment_allocations where payment_id = p.id;
  if used + new.amount_minor > p.amount_minor then raise exception 'that is more than the % left on this payment', p.amount_minor - used; end if;
  return new;
end $$;

create or replace function public.propose_credit(p_statement uuid, p_amount bigint, p_reason text) returns uuid language plpgsql security definer set search_path = public as $$
declare s statements; r uuid;
begin
  select * into s from statements where id = p_statement;
  if s.id is null or not app.has_perm(s.company_id, 'royalties', 'create', null, null, s.branch_id) then raise exception 'you can''t credit this statement' using errcode = '42501'; end if;
  if s.status <> 'issued' then raise exception 'only an issued statement can be credited'; end if;
  if p_amount > app.statement_outstanding(s.id) then raise exception 'a credit can''t be more than what is still owed'; end if;
  insert into credit_notes(company_id, statement_id, amount_minor, reason, proposed_by) values (s.company_id, s.id, p_amount, trim(p_reason), auth.uid()) returning id into r; return r;
exception when unique_violation then raise exception 'a credit note for this statement is already waiting for a decision';
end $$;
create or replace function public.decide_credit(p_id uuid, p_issue boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare c credit_notes; s statements;
begin
  select * into c from credit_notes where id = p_id; select * into s from statements where id = c.statement_id for update; select * into c from credit_notes where id = p_id for update;
  if c.id is null or not app.has_perm(c.company_id, 'royalties', 'approve', null, null, s.branch_id) then raise exception 'you can''t decide this credit note' using errcode = '42501'; end if;
  if c.status <> 'proposed' then raise exception 'this credit note was already decided'; end if;
  if p_issue then
    if c.proposed_by = auth.uid() and not app.sole_member(c.company_id) then raise exception 'a different person must approve this credit note'; end if;
    if c.amount_minor > app.statement_outstanding(s.id) then raise exception 'a credit can''t be more than what is still owed'; end if;
    update credit_notes set status = 'issued', number = app.next_number(c.company_id, 'credit_note', 'CRN'), decided_by = auth.uid(), decided_at = now(), decision_note = coalesce(trim(p_note), '') where id = c.id;
  else update credit_notes set status = 'declined', decided_by = auth.uid(), decided_at = now(), decision_note = coalesce(trim(p_note), '') where id = c.id; end if;
end $$;
create or replace function public.open_dispute(p_statement uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare s statements;
begin
  select * into s from statements where id = p_statement;
  if s.id is null or not app.has_perm(s.company_id, 'royalties', 'create', null, null, s.branch_id) then raise exception 'you can''t record a dispute here' using errcode = '42501'; end if;
  if s.status <> 'issued' then raise exception 'only an issued statement can be disputed'; end if;
  insert into statement_disputes(company_id, statement_id, reason, opened_by) values (s.company_id, s.id, trim(p_reason), auth.uid());
exception when unique_violation then raise exception 'this statement already has an open dispute';
end $$;
create or replace function public.resolve_dispute(p_id uuid, p_upheld boolean, p_resolution text) returns void language plpgsql security definer set search_path = public as $$
declare d statement_disputes; s statements;
begin
  select * into d from statement_disputes where id = p_id for update; select * into s from statements where id = d.statement_id;
  if d.id is null or not app.has_perm(d.company_id, 'royalties', 'approve', null, null, s.branch_id) then raise exception 'you can''t settle this dispute' using errcode = '42501'; end if;
  if d.status <> 'open' then raise exception 'this dispute is already settled'; end if;
  update statement_disputes set status = case when p_upheld then 'upheld' else 'rejected' end, resolution = trim(coalesce(p_resolution, '')), resolved_by = auth.uid(), resolved_at = now() where id = d.id;
end $$;

-- Closing a month: afterwards its sales, statements and payments can't be added or changed. Reopening needs a reason and stays on record.
create table public.period_closes (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, month date not null check (extract(day from month) = 1),
  closed_by uuid not null, closed_at timestamptz not null default now(), reopened_by uuid, reopened_at timestamptz, reopen_reason text check (reopened_at is null or length(trim(reopen_reason)) >= 3), unique (id, company_id));
create unique index period_closes_one on public.period_closes(company_id, month) where reopened_at is null;
alter table public.period_closes enable row level security; grant select on public.period_closes to authenticated;
create policy period_closes_sel on public.period_closes for select using (app.has_perm(company_id, 'royalties', 'view') or app.has_perm(company_id, 'sales', 'view') or app.support_can_read(company_id));
create or replace function app.month_closed(p_company uuid, p_day date) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from period_closes where company_id = p_company and month = date_trunc('month', p_day)::date and reopened_at is null) $$;
create or replace function app.guard_closed_month() returns trigger language plpgsql security definer set search_path = public as $$
declare d date;
begin
  if tg_op = 'DELETE' then
    if current_setting('app.purging', true) = 'on' then return old; end if;
    d := (to_jsonb(old) ->> tg_argv[0])::date;
  else d := (to_jsonb(new) ->> tg_argv[0])::date; end if;
  perform pg_advisory_xact_lock_shared(hashtextextended(coalesce(new.company_id, old.company_id)::text || 'close', 0));   -- wait for a close that is being decided
  if app.month_closed(coalesce(new.company_id, old.company_id), d) or (tg_op = 'UPDATE' and app.month_closed(old.company_id, (to_jsonb(old) ->> tg_argv[0])::date)) then raise exception 'that month is closed; reopen it first'; end if;
  return coalesce(new, old);
end $$;
create trigger closed_month_sales before insert or update or delete on public.sales_reports for each row execute function app.guard_closed_month('period');
create trigger closed_month_statements before insert or update or delete on public.statements for each row execute function app.guard_closed_month('period');
create trigger closed_month_payments before insert or update or delete on public.partner_payments for each row execute function app.guard_closed_month('received_on');
create or replace function public.close_month(p_company uuid, p_month date) returns void language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not app.has_perm(p_company, 'royalties', 'approve') then raise exception 'you can''t close a month' using errcode = '42501'; end if;
  if extract(day from p_month) <> 1 or p_month + interval '1 month' > app.today(p_company) then raise exception 'only a month that has ended can be closed'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || 'close', 0));
  select count(*) into n from statements where company_id = p_company and period = p_month and status in ('draft','in_review','approved');
  if n > 0 then raise exception 'finish or void the statements for that month first: % still open', n; end if;
  insert into period_closes(company_id, month, closed_by) values (p_company, p_month, auth.uid());
exception when unique_violation then raise exception 'that month is already closed';
end $$;
create or replace function public.reopen_month(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare c period_closes;
begin
  select * into c from period_closes where id = p_id for update;
  if c.id is null or not app.has_perm(c.company_id, 'royalties', 'approve') then raise exception 'you can''t reopen this month' using errcode = '42501'; end if;
  if c.reopened_at is not null then raise exception 'that month is already open'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'say why the month is being reopened'; end if;
  update period_closes set reopened_at = now(), reopened_by = auth.uid(), reopen_reason = trim(p_reason) where id = p_id;
end $$;

-- Returns to a supplier: goods leave stock, and stop counting towards what may be paid until the supplier replaces them.
alter table public.stock_movements drop constraint stock_movements_kind_check, add constraint stock_movements_kind_check check (kind in ('receipt','issue','transfer_out','transfer_in','adjustment','wastage','count','supplier_return'));
alter table public.stock_movements add constraint stock_movements_return_check check (kind <> 'supplier_return' or qty < 0);
create table public.supplier_returns (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade, branch_id uuid not null, po_id uuid not null, po_line_id uuid not null,
  number text not null, qty numeric not null check (qty > 0), value_minor bigint not null check (value_minor >= 0), reason text not null check (length(trim(reason)) between 3 and 500),
  status text not null default 'sent' check (status in ('sent','credited','replaced')), supplier_ref text not null default '' check (length(supplier_ref) <= 120),
  created_by uuid not null, created_at timestamptz not null default now(), settled_by uuid, settled_at timestamptz,
  unique (id, company_id), unique (company_id, number),
  foreign key (branch_id, company_id) references public.branches(id, company_id), foreign key (po_id, company_id) references public.purchase_orders(id, company_id), foreign key (po_line_id, company_id) references public.po_lines(id, company_id));
create index supplier_returns_po on public.supplier_returns(po_id);
alter table public.supplier_returns enable row level security; grant select on public.supplier_returns to authenticated;
create policy supplier_returns_sel on public.supplier_returns for select using (app.has_perm(company_id, 'purchasing', 'view', null, null, branch_id) or app.support_can_read(company_id));
create or replace function public.return_goods(p_line uuid, p_qty numeric, p_reason text) returns text language plpgsql security definer set search_path = public as $$
declare l po_lines; o purchase_orders; back numeric; num text; item text;
begin
  select * into l from po_lines where id = p_line for update; select * into o from purchase_orders where id = l.po_id;
  if l.id is null or not app.has_perm(l.company_id, 'purchasing', 'create', null, null, o.branch_id) then raise exception 'you can''t return goods on this order' using errcode = '42501'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'enter how many are going back'; end if;
  select coalesce(sum(qty), 0) into back from supplier_returns where po_line_id = l.id and status <> 'replaced';
  if p_qty > l.qty_received - back then raise exception 'only % of this item can still go back', trim_scale(l.qty_received - back); end if;
  num := app.next_number(l.company_id, 'supplier_return', 'RTN');
  insert into supplier_returns(company_id, branch_id, po_id, po_line_id, number, qty, value_minor, reason, created_by) values (l.company_id, o.branch_id, o.id, l.id, num, p_qty, round(p_qty * l.unit_price_minor), trim(p_reason), auth.uid());
  insert into stock_movements(company_id, branch_id, item_id, qty, kind, ref, note, created_by) values (l.company_id, o.branch_id, l.item_id, -p_qty, 'supplier_return', num, trim(p_reason), auth.uid());
  select name into item from catalog_items where id = l.item_id;
  insert into notifications(company_id, user_id, title, body, href) select l.company_id, m.user_id, 'Goods returned on order ' || o.number, trim_scale(p_qty) || ' × ' || item || ': ' || trim(p_reason), '/portal' from memberships m where m.company_id = l.company_id and m.supplier_id = o.supplier_id and m.status = 'active' and m.external_kind is not null;
  return num;
end $$;
create or replace function public.settle_return(p_id uuid, p_to text, p_ref text) returns void language plpgsql security definer set search_path = public as $$
declare r supplier_returns; l po_lines;
begin
  select * into r from supplier_returns where id = p_id for update; select * into l from po_lines where id = r.po_line_id;
  if r.id is null or not app.has_perm(r.company_id, 'purchasing', 'create', null, null, r.branch_id) then raise exception 'you can''t settle this return' using errcode = '42501'; end if;
  if r.status <> 'sent' then raise exception 'this return is already settled'; end if;
  if p_to not in ('credited','replaced') then raise exception 'choose credited or replaced'; end if;
  update supplier_returns set status = p_to, supplier_ref = trim(coalesce(p_ref, '')), settled_by = auth.uid(), settled_at = now() where id = r.id;
  if p_to = 'replaced' then insert into stock_movements(company_id, branch_id, item_id, qty, kind, ref, note, created_by) values (r.company_id, r.branch_id, l.item_id, r.qty, 'receipt', r.number, '', auth.uid()); end if;
end $$;
create or replace function public.order_match(p_po uuid) returns table(received_minor bigint, approved_minor bigint) language sql stable set search_path = public as $$
  select coalesce((select round(sum(l.qty_received * l.unit_price_minor))::bigint from po_lines l where l.po_id = p_po), 0) - coalesce((select sum(r.value_minor)::bigint from supplier_returns r where r.po_id = p_po and r.status <> 'replaced'), 0),
         coalesce((select sum(i.amount_minor)::bigint from supplier_invoices i where i.po_id = p_po and i.status in ('approved','paid')), 0) $$;

-- How each supplier does, from orders the person can see.
create or replace function public.supplier_performance(p_company uuid) returns table(supplier_id uuid, name text, orders int, spend_minor bigint, complete int, avg_days numeric, promised int, on_time int, received numeric, rejected numeric, returned numeric, open_returns int)
language sql stable set search_path = public as $$
  with o as (select p.*, (select max(g.created_at) from goods_receipts g where g.po_id = p.id) last_in from purchase_orders p where p.company_id = p_company and p.status <> 'cancelled' and p.created_at > now() - interval '12 months'),
  q as (select o.supplier_id, sum(l.qty_received) got, (select coalesce(sum(rl.qty_rejected), 0) from receipt_lines rl join po_lines l2 on l2.id = rl.po_line_id join o o2 on o2.id = l2.po_id where o2.supplier_id = o.supplier_id) bad from o join po_lines l on l.po_id = o.id group by o.supplier_id)
  select s.id, s.name, count(o.id)::int, coalesce(sum(o.total_minor), 0)::bigint, count(*) filter (where o.status = 'received')::int,
    round(avg(extract(epoch from o.last_in - o.created_at) / 86400) filter (where o.status = 'received'), 1),
    count(*) filter (where o.expected_on is not null and (o.status = 'received' or o.expected_on < app.today(p_company)))::int,
    count(*) filter (where o.expected_on is not null and o.status = 'received' and (o.last_in at time zone b.timezone)::date <= o.expected_on)::int,
    coalesce(max(q.got), 0), coalesce(max(q.bad), 0),
    coalesce((select sum(r.qty) from supplier_returns r join o o3 on o3.id = r.po_id where o3.supplier_id = s.id), 0), (select count(*)::int from supplier_returns r join o o3 on o3.id = r.po_id where o3.supplier_id = s.id and r.status = 'sent')
  from suppliers s join o on o.supplier_id = s.id join branches b on b.id = o.branch_id left join q on q.supplier_id = s.id where s.company_id = p_company group by s.id, s.name order by 4 desc $$;
revoke all on function public.propose_credit(uuid, bigint, text), public.decide_credit(uuid, boolean, text), public.open_dispute(uuid, text), public.resolve_dispute(uuid, boolean, text), public.close_month(uuid, date), public.reopen_month(uuid, text), public.return_goods(uuid, numeric, text), public.settle_return(uuid, text, text), public.supplier_performance(uuid), app.month_closed(uuid, date) from public;
grant execute on function public.propose_credit(uuid, bigint, text), public.decide_credit(uuid, boolean, text), public.open_dispute(uuid, text), public.resolve_dispute(uuid, boolean, text), public.close_month(uuid, date), public.reopen_month(uuid, text), public.return_goods(uuid, numeric, text), public.settle_return(uuid, text, text), public.supplier_performance(uuid) to authenticated;
do $$ declare t text; begin foreach t in array array['credit_notes','statement_disputes','period_closes','supplier_returns'] loop execute format('create trigger audit_%s after insert or update or delete on public.%I for each row execute function app.audit()', t, t); end loop; end $$;
