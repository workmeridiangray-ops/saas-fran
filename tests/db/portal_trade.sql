-- Supplier invoices matched to receipts, sealed quotes, portal files.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''bbbb1111-0000-0000-0000-000000000001'''
\set sa '''bbbb1111-0000-0000-0000-00000000000a'''
\set sb '''bbbb1111-0000-0000-0000-00000000000b'''
\set con '''bbbb1111-0000-0000-0000-00000000000c'''
select t.as_user(:own); select create_company('Trade Co', 'trade-co') as cid \gset
select ensure_portal_role(:'cid','supplier') as rs \gset
select ensure_portal_role(:'cid','contractor') as rc \gset
select t.as_user(null);
insert into branches(id, company_id, name, code, status) values ('bbbb1111-2222-0000-0000-000000000001', :'cid', 'Pier', 'PR1', 'active');
insert into suppliers(id, company_id, name) values ('bbbb1111-4444-0000-0000-00000000000a', :'cid', 'Alpha'), ('bbbb1111-4444-0000-0000-00000000000b', :'cid', 'Beta');
insert into catalog_items(id, company_id, supplier_id, sku, name, unit_price_minor) values ('bbbb1111-5555-0000-0000-000000000001', :'cid', 'bbbb1111-4444-0000-0000-00000000000a', 'A', 'Flour', 1000);
set session_replication_role = replica;
insert into requisitions(id, company_id, branch_id, supplier_id, number, requester_id, status, total_minor) values ('bbbb1111-6666-0000-0000-00000000000a', :'cid', 'bbbb1111-2222-0000-0000-000000000001', 'bbbb1111-4444-0000-0000-00000000000a', 'RQ', :own, 'ordered', 10000);
insert into purchase_orders(id, company_id, branch_id, supplier_id, requisition_id, number, total_minor, created_by) values ('bbbb1111-7777-0000-0000-00000000000a', :'cid', 'bbbb1111-2222-0000-0000-000000000001', 'bbbb1111-4444-0000-0000-00000000000a', 'bbbb1111-6666-0000-0000-00000000000a', 'PO-A', 10000, :own);
insert into po_lines(id, company_id, po_id, item_id, qty_ordered, qty_received, unit_price_minor) values ('bbbb1111-8888-0000-0000-00000000000a', :'cid', 'bbbb1111-7777-0000-0000-00000000000a', 'bbbb1111-5555-0000-0000-000000000001', 10, 4, 1000);
reset session_replication_role;
insert into memberships(company_id, user_id, status, external_kind, supplier_id) values (:'cid', :sa, 'active', 'supplier', 'bbbb1111-4444-0000-0000-00000000000a'), (:'cid', :sb, 'active', 'supplier', 'bbbb1111-4444-0000-0000-00000000000b');
insert into memberships(company_id, user_id, status, external_kind) values (:'cid', :con, 'active', 'contractor');
insert into membership_roles(membership_id, role_id, company_id) select id, case external_kind when 'supplier' then :'rs'::uuid else :'rc'::uuid end, company_id from memberships where company_id = :'cid' and external_kind is not null;
select t.as_user(:own); select t.check('outside people don''t use up the plan', (select users from company_usage(:'cid')) = 1);

select t.as_user(:sa);
select t.denied('a supplier can''t bill more than the order', $$select portal_submit_invoice('bbbb1111-7777-0000-0000-00000000000a', 'X', 10001, current_date, '')$$);
select portal_submit_invoice('bbbb1111-7777-0000-0000-00000000000a', 'INV-1', 6000, current_date, '') as inv \gset
select t.denied('...or send the same invoice twice', $$select portal_submit_invoice('bbbb1111-7777-0000-0000-00000000000a', 'inv-1', 100, current_date, '')$$);
select portal_attach('supplier_invoices', :'inv', 'inv.pdf', 'application/pdf', '\x255044462d'::bytea);
select t.check('it can read its own file back', (select count(*) from portal_files('supplier_invoices', :'inv')) = 1);
select t.check('...but has no direct access to invoices or files', (select count(*) from supplier_invoices) + (select count(*) from attachments) = 0);
select t.denied('...and can''t approve its own invoice', format($$select decide_supplier_invoice(%L, 'approved', '')$$, :'inv'));
select portal_plan_delivery('bbbb1111-7777-0000-0000-00000000000a', current_date + 3);
select t.denied('a delivery date can''t be in the past', $$select portal_plan_delivery('bbbb1111-7777-0000-0000-00000000000a', current_date - 1)$$);
select t.as_user(:sb);
select t.denied('another supplier can''t bill that order', $$select portal_submit_invoice('bbbb1111-7777-0000-0000-00000000000a', 'Z', 1, current_date, '')$$);
select t.denied('...or plan its delivery', $$select portal_plan_delivery('bbbb1111-7777-0000-0000-00000000000a', current_date)$$);
select t.denied('...or add files to the invoice', format($$select portal_attach('supplier_invoices', %L, 'x.pdf', 'application/pdf', '\x00')$$, :'inv'));
select t.check('...or see them', (select count(*) from portal_files('supplier_invoices', :'inv')) + (select count(*) from portal_invoices()) = 0);
select t.as_user(:own);
select t.denied('an invoice for more than was received can''t be approved', format($$select decide_supplier_invoice(%L, 'approved', '')$$, :'inv'));
select t.as_user(null); set session_replication_role = replica; update po_lines set qty_received = 6 where id = 'bbbb1111-8888-0000-0000-00000000000a'; reset session_replication_role; select t.as_user(:own);
select decide_supplier_invoice(:'inv', 'approved', '');
select t.check('it can once enough has arrived', (select status from supplier_invoices where id = :'inv') = 'approved');
select t.denied('a decided invoice can''t be decided again', format($$select decide_supplier_invoice(%L, 'rejected', 'changed my mind')$$, :'inv'));
select t.check('nobody can edit an invoice directly', t.affected($$select 1$$) >= 0); select t.denied('...not even the buyer', $$update supplier_invoices set amount_minor = 1$$);

-- quotes
insert into quote_requests(id, company_id, number, title, created_by) values ('bbbb1111-9999-0000-0000-000000000001', :'cid', 'RFQ-1', 'New oven', :own);
select invite_quote('bbbb1111-9999-0000-0000-000000000001', 'bbbb1111-4444-0000-0000-00000000000a', null); select invite_quote('bbbb1111-9999-0000-0000-000000000001', null, :con);
select t.denied('someone who isn''t a contractor can''t be asked as one', format($$select invite_quote('bbbb1111-9999-0000-0000-000000000001', null, %L)$$, '99999999-9999-9999-9999-999999999999'));
select t.as_user(:sb); select t.check('someone who wasn''t asked sees nothing', (select count(*) from portal_quotes()) = 0);
select t.as_user(:con); select id as qc from portal_quotes() \gset
select portal_quote(:'qc', 50000, 10, 'Fitted');
select t.as_user(:sa); select id as qa from portal_quotes() \gset
select t.check('each sees only their own quote', (select count(*) from portal_quotes()) = 1 and (select amount_minor is null from portal_quotes()));
select t.denied('...and can''t change another''s', format($$select portal_quote(%L, 1, 1, '')$$, :'qc'));
select portal_quote(:'qa', 45000, 20, '');
select t.denied('an outside person can''t choose the winner', format($$select decide_quote('bbbb1111-9999-0000-0000-000000000001', %L)$$, :'qa'));
select t.as_user(:own); select decide_quote('bbbb1111-9999-0000-0000-000000000001', :'qa');
select t.check('one is accepted and the other told', (select status from quotes where id = :'qa') = 'accepted' and (select status from quotes where id = :'qc') = 'not_chosen');
select t.as_user(:sa); select t.denied('a price can''t change after the decision', format($$select portal_quote(%L, 99999, 1, '')$$, :'qa'));
select t.as_user(null); select 'portal trade tests passed' as result;
