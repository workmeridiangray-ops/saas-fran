-- Outside people: a supplier sees and acknowledges only its own orders; contractors and auditors get narrow roles.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''77777777-0000-0000-0000-000000000001'''
\set supa '''77777777-0000-0000-0000-000000000002'''
\set supb '''77777777-0000-0000-0000-000000000003'''
\set con  '''77777777-0000-0000-0000-000000000004'''
\set other '''77777777-0000-0000-0000-000000000005'''

select t.as_user(:own);
select create_company('Portal Co', 'portal-test-co') as cid \gset
select t.as_user(:other);
select create_company('Portal Other', 'portal-other-co') as cid2 \gset
select t.as_user(null);
insert into branches(id, company_id, name, code, status) values ('77777777-2222-0000-0000-000000000001', :'cid', 'Harbour', 'PH1', 'active');
insert into suppliers(id, company_id, name) values ('77777777-4444-0000-0000-00000000000a', :'cid', 'Alpha Foods'), ('77777777-4444-0000-0000-00000000000b', :'cid', 'Beta Beverages');
insert into catalog_items(id, company_id, supplier_id, sku, name, unit_price_minor) values ('77777777-5555-0000-0000-000000000001', :'cid', '77777777-4444-0000-0000-00000000000a', 'AF-1', 'Flour', 300);
set session_replication_role = replica;   -- fixtures only: skip the approval workflow triggers
insert into requisitions(id, company_id, branch_id, supplier_id, number, requester_id, status, total_minor) values
  ('77777777-6666-0000-0000-00000000000a', :'cid', '77777777-2222-0000-0000-000000000001', '77777777-4444-0000-0000-00000000000a', 'RQ-A', :own, 'approved', 3000),
  ('77777777-6666-0000-0000-00000000000b', :'cid', '77777777-2222-0000-0000-000000000001', '77777777-4444-0000-0000-00000000000b', 'RQ-B', :own, 'approved', 9000);
insert into purchase_orders(id, company_id, branch_id, supplier_id, requisition_id, number, total_minor, created_by) values
  ('77777777-7777-0000-0000-00000000000a', :'cid', '77777777-2222-0000-0000-000000000001', '77777777-4444-0000-0000-00000000000a', '77777777-6666-0000-0000-00000000000a', 'PO-A', 3000, :own),
  ('77777777-7777-0000-0000-00000000000b', :'cid', '77777777-2222-0000-0000-000000000001', '77777777-4444-0000-0000-00000000000b', '77777777-6666-0000-0000-00000000000b', 'PO-B', 9000, :own);
insert into po_lines(company_id, po_id, item_id, qty_ordered, unit_price_minor) values (:'cid', '77777777-7777-0000-0000-00000000000a', '77777777-5555-0000-0000-000000000001', 10, 300);

reset session_replication_role;

-- roles are fixed by the system, and only people allowed to invite can create them
select t.as_user(:own);
select ensure_portal_role(:'cid', 'supplier') as role_sup \gset
select ensure_portal_role(:'cid', 'contractor') as role_con \gset
select t.check('asking twice gives the same role', ensure_portal_role(:'cid', 'supplier') = :'role_sup');
select t.denied('an unknown portal type is refused', $$select ensure_portal_role((select company_id from roles limit 1), 'admin')$$);
select t.as_user(:other);
select t.denied('another company cannot create roles in ours', format($$select ensure_portal_role(%L, 'supplier')$$, :'cid'));
select t.as_user(null);
select t.check('the supplier role has no grants at all', (select grants from roles where id = :'role_sup') = '[]'::jsonb);

insert into memberships(id, company_id, user_id, status, external_kind, supplier_id) values ('77777777-3333-0000-0000-00000000000a', :'cid', :supa, 'active', 'supplier', '77777777-4444-0000-0000-00000000000a');
insert into memberships(id, company_id, user_id, status, external_kind, supplier_id) values ('77777777-3333-0000-0000-00000000000b', :'cid', :supb, 'active', 'supplier', '77777777-4444-0000-0000-00000000000b');
insert into membership_roles(membership_id, role_id, company_id) values ('77777777-3333-0000-0000-00000000000a', :'role_sup', :'cid'), ('77777777-3333-0000-0000-00000000000b', :'role_sup', :'cid');
select t.denied('a supplier membership must name a supplier', format($$insert into memberships(company_id, user_id, status, external_kind) values (%L, %L, 'active', 'supplier')$$, :'cid', '77777777-0000-0000-0000-0000000000ff'));
select t.denied('a non-supplier membership cannot carry a supplier', format($$insert into memberships(company_id, user_id, status, external_kind, supplier_id) values (%L, %L, 'active', 'contractor', '77777777-4444-0000-0000-00000000000a')$$, :'cid', '77777777-0000-0000-0000-0000000000fe'));

select t.as_user(:supa);
select t.check('a supplier sees exactly its own order', (select count(*) from portal_orders()) = 1 and (select number from portal_orders()) = 'PO-A');
select t.check('...with the branch name and nothing else about the company', (select branch from portal_orders()) = 'Harbour');
select t.check('...and its lines', (select count(*) from portal_order_lines('77777777-7777-0000-0000-00000000000a')) = 1);
select t.check('...but not another supplier''s lines', (select count(*) from portal_order_lines('77777777-7777-0000-0000-00000000000b')) = 0);
select t.check('a supplier cannot read purchase orders directly', (select count(*) from purchase_orders) = 0);
select t.check('...or suppliers, branches, requisitions or tasks', (select count(*) from suppliers) + (select count(*) from branches) + (select count(*) from requisitions) + (select count(*) from tasks) = 0);
select t.denied('cannot acknowledge another supplier''s order', $$select portal_acknowledge('77777777-7777-0000-0000-00000000000b', 'mine now')$$);
select portal_acknowledge('77777777-7777-0000-0000-00000000000a', 'Will deliver Tuesday');
select t.check('own order is acknowledged with the note', (select acknowledged_at is not null and supplier_note = 'Will deliver Tuesday' from portal_orders()));
select t.denied('an order can''t be acknowledged twice', $$select portal_acknowledge('77777777-7777-0000-0000-00000000000a', 'again')$$);
select t.check('a supplier cannot edit orders directly', t.affected($$update purchase_orders set total_minor = 1$$) = 0);

select t.as_user(:supb);
select t.check('the other supplier sees only theirs and it is not acknowledged', (select count(*) from portal_orders()) = 1 and (select acknowledged_at is null from portal_orders()));

select t.as_user(:own);
select t.check('the company sees the acknowledgement', (select acknowledged_at is not null from purchase_orders where number = 'PO-A'));
select t.as_user(:other);
select t.check('another company sees none of it', (select count(*) from portal_orders()) = 0 and (select count(*) from purchase_orders) = 0);

-- a suspended supplier loses access at once
select t.as_user(null);
update memberships set status = 'suspended' where id = '77777777-3333-0000-0000-00000000000b';
select t.as_user(:supb);
select t.check('a suspended supplier sees nothing', (select count(*) from portal_orders()) = 0);

-- contractor: only their own tasks
select t.as_user(null);
insert into memberships(id, company_id, user_id, status, external_kind) values ('77777777-3333-0000-0000-0000000000c1', :'cid', :con, 'active', 'contractor');
insert into membership_roles(membership_id, role_id, company_id) values ('77777777-3333-0000-0000-0000000000c1', :'role_con', :'cid');
insert into tasks(company_id, branch_id, title, assignee_id, created_by) values (:'cid', '77777777-2222-0000-0000-000000000001', 'Fix gate', :con, :own), (:'cid', '77777777-2222-0000-0000-000000000001', 'Internal job', :own, :own);
select t.as_user(:con);
select t.check('a contractor sees only the task assigned to them', (select count(*) from tasks) = 1 and (select title from tasks) = 'Fix gate');
select t.check('...and no branches, suppliers or orders', (select count(*) from branches) + (select count(*) from suppliers) + (select count(*) from purchase_orders) = 0);
select t.check('...and cannot call the supplier functions', (select count(*) from portal_orders()) = 0);
select t.denied('a contractor cannot create tasks', format($$insert into tasks(company_id, title, created_by) values (%L, 'sneaky', %L)$$, :'cid', :'con'));
select t.as_user(null);
select 'portal tests passed' as result;
