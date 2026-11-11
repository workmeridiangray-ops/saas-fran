-- Outside people (suppliers, contractors, auditors) get a narrow membership and a simple portal.
-- They have no table grants beyond a small role; suppliers see only their own orders through functions.

alter table public.memberships add column external_kind text check (external_kind in ('supplier','contractor','auditor')), add column supplier_id uuid;
alter table public.memberships add foreign key (supplier_id, company_id) references public.suppliers(id, company_id);
alter table public.memberships add check ((external_kind = 'supplier') = (supplier_id is not null));
alter table public.invitations add column external_kind text check (external_kind in ('supplier','contractor','auditor')), add column supplier_id uuid;
alter table public.invitations add foreign key (supplier_id, company_id) references public.suppliers(id, company_id);
alter table public.invitations add check ((external_kind = 'supplier') = (supplier_id is not null));

alter table public.purchase_orders add column acknowledged_at timestamptz, add column acknowledged_by uuid, add column supplier_note text check (length(supplier_note) <= 500);

-- The role an outside person gets is fixed here, never chosen by whoever sends the invitation.
create or replace function public.ensure_portal_role(p_company uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g jsonb; n text; r uuid;
begin
  if not app.has_perm(p_company, 'users', 'create') then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_kind = 'contractor' then n := 'Portal: Contractor'; g := '[{"resource":"tasks","actions":["view","edit"],"ownOnly":true}]';
  elsif p_kind = 'auditor' then n := 'Portal: Auditor'; g := '[{"resource":"inspections","actions":["view","create","edit"]},{"resource":"tasks","actions":["view","create"]},{"resource":"branches","actions":["view"]}]';
  elsif p_kind = 'supplier' then n := 'Portal: Supplier'; g := '[]';
  else raise exception 'unknown portal type'; end if;
  insert into roles(company_id, name, grants) values (p_company, n, g) on conflict (company_id, name) do nothing;
  select id into r from roles where company_id = p_company and name = n;
  return r;
end $$;
revoke all on function public.ensure_portal_role(uuid, text) from public; grant execute on function public.ensure_portal_role(uuid, text) to authenticated;

-- A supplier's orders: only those for the supplier their membership is tied to.
create or replace function public.portal_orders() returns table (id uuid, company_id uuid, company text, number text, branch text, status text, total_minor bigint, created_at timestamptz, acknowledged_at timestamptz, supplier_note text)
language sql stable security definer set search_path = public as $$
  select po.id, po.company_id, c.name, po.number, b.name, po.status, po.total_minor, po.created_at, po.acknowledged_at, po.supplier_note
    from purchase_orders po
    join memberships m on m.supplier_id = po.supplier_id and m.company_id = po.company_id and m.user_id = auth.uid() and m.status = 'active' and m.external_kind = 'supplier'
    join companies c on c.id = po.company_id and c.status <> 'closed'
    join branches b on b.id = po.branch_id and b.company_id = po.company_id
   order by po.created_at desc
$$;
create or replace function public.portal_order_lines(p_po uuid) returns table (sku text, name text, qty_ordered numeric, qty_received numeric, unit_price_minor bigint)
language sql stable security definer set search_path = public as $$
  select i.sku, i.name, l.qty_ordered, l.qty_received, l.unit_price_minor
    from po_lines l join catalog_items i on i.id = l.item_id and i.company_id = l.company_id
    join purchase_orders po on po.id = l.po_id and po.company_id = l.company_id
    join memberships m on m.supplier_id = po.supplier_id and m.company_id = po.company_id and m.user_id = auth.uid() and m.status = 'active' and m.external_kind = 'supplier'
   where l.po_id = p_po
$$;
create or replace function public.portal_acknowledge(p_po uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update purchase_orders po set acknowledged_at = now(), acknowledged_by = auth.uid(), supplier_note = nullif(trim(coalesce(p_note, '')), '')
   where po.id = p_po and po.acknowledged_at is null and po.status in ('sent','partially_received')
     and exists (select 1 from memberships m where m.supplier_id = po.supplier_id and m.company_id = po.company_id and m.user_id = auth.uid() and m.status = 'active' and m.external_kind = 'supplier');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'That order can''t be acknowledged: it isn''t yours, is already acknowledged, or is closed.'; end if;
end $$;
revoke all on function public.portal_orders(), public.portal_order_lines(uuid), public.portal_acknowledge(uuid, text) from public;
grant execute on function public.portal_orders(), public.portal_order_lines(uuid), public.portal_acknowledge(uuid, text) to authenticated;
