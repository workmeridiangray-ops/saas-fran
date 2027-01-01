-- Credit notes, disputes, month close, supplier returns.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee3333-0000-0000-0000-000000000001'''
\set fin '''eeee3333-0000-0000-0000-000000000002'''
\set emp '''eeee3333-0000-0000-0000-000000000003'''
\set out '''eeee3333-0000-0000-0000-000000000004'''
\set st '''eeee3333-7777-0000-0000-000000000001'''
select t.as_user(:own); select create_company('Month Co', 'month-co') as cid \gset
insert into franchise_partners(id, company_id, name) values ('eeee3333-5555-0000-0000-000000000001', :'cid', 'Lake LLC');
insert into branches(id, company_id, name, code, status, ownership, partner_id) values ('eeee3333-2222-0000-0000-000000000001', :'cid', 'Lake', 'L1', 'active', 'franchise', 'eeee3333-5555-0000-0000-000000000001');
select id as rf from roles where company_id = :'cid' and name = 'Finance' \gset
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
select t.as_user(null);
insert into memberships(id, company_id, user_id, status) values ('eeee3333-3333-0000-0000-000000000002', :'cid', :fin, 'active'), ('eeee3333-3333-0000-0000-000000000003', :'cid', :emp, 'active');
insert into membership_roles(membership_id, role_id, company_id) values ('eeee3333-3333-0000-0000-000000000002', :'rf', :'cid'), ('eeee3333-3333-0000-0000-000000000003', :'re', :'cid');
insert into royalty_rules(id, company_id, partner_id, version, type, rate_bp, effective_from) values ('eeee3333-6666-0000-0000-000000000001', :'cid', null, 1, 'percent', 500, '2026-01-01');
insert into sales_reports(company_id, branch_id, period, gross_minor, submitted_by) values (:'cid', 'eeee3333-2222-0000-0000-000000000001', '2026-03-01', 2000000, :fin);
insert into statements(id, company_id, partner_id, branch_id, period, rule_id, rule_version, base_minor, royalty_minor, minimum_applied, prepared_by) values (:st, :'cid', 'eeee3333-5555-0000-0000-000000000001', 'eeee3333-2222-0000-0000-000000000001', '2026-03-01', 'eeee3333-6666-0000-0000-000000000001', 1, 2000000, 100000, false, :fin);
select t.as_user(:own);
select t.denied('a draft can''t be credited', format('select propose_credit(%L, 100, ''too much'')', :st)); select t.denied('a month with an unfinished statement can''t be closed', format('select close_month(%L, ''2026-03-01'')', :'cid'));
update statements set status = 'in_review' where id = :st; update statements set status = 'approved' where id = :st; update statements set status = 'issued', number = 'ROY-T1', due_date = '2026-04-15' where id = :st;
-- Credit
select t.as_user(:fin); select t.denied('no credit beyond what is owed', format('select propose_credit(%L, 100001, ''too much'')', :st));
select propose_credit(:st, 30000, 'Counted twice') as crn \gset
select t.check('a proposal changes nothing', app.statement_outstanding(:st) = 100000); select t.denied('the proposer can''t approve it', format('select decide_credit(%L, true, '''')', :'crn'));
select t.denied('nor write one directly', format('insert into credit_notes(company_id, statement_id, amount_minor, reason, proposed_by, status, number) values (%L, %L, 5, ''abc'', %L, ''issued'', ''X'')', :'cid', :st, :fin));
select t.as_user(:emp); select t.denied('staff can''t decide', format('select decide_credit(%L, true, '''')', :'crn')); select t.check('nor see it', (select count(*) from credit_notes) = 0);
select t.as_user(:own); select decide_credit(:'crn', true, ''); select t.check('issued: less is owed', app.statement_outstanding(:st) = 70000); select t.denied('not twice', format('select decide_credit(%L, true, '''')', :'crn'));
insert into partner_payments(id, company_id, partner_id, amount_minor, received_on, recorded_by) values ('eeee3333-8888-0000-0000-000000000001', :'cid', 'eeee3333-5555-0000-0000-000000000001', 100000, '2026-03-20', :own);
select t.denied('a payment can''t go past the credited amount', format('insert into payment_allocations(company_id, payment_id, statement_id, amount_minor) values (%L, ''eeee3333-8888-0000-0000-000000000001'', %L, 70001)', :'cid', :st));
insert into payment_allocations(company_id, payment_id, statement_id, amount_minor) values (:'cid', 'eeee3333-8888-0000-0000-000000000001', :st, 70000); select t.check('paid off', app.statement_outstanding(:st) = 0);
-- Dispute
select t.as_user(:fin); select open_dispute(:st, 'Says the refund was missed'); select t.denied('one at a time', format('select open_dispute(%L, ''Again and again'')', :st)); select id as dis from statement_disputes \gset
select t.as_user(:own); select t.denied('a settlement needs words', format('select resolve_dispute(%L, true, '''')', :'dis')); select resolve_dispute(:'dis', true, 'Credited'); select t.check('settled', (select status from statement_disputes) = 'upheld');
-- Month close
select t.denied('not the month we are in', format('select close_month(%L, date_trunc(''month'', app.today(%L))::date)', :'cid', :'cid'));
select t.as_user(:emp); select t.denied('staff can''t close', format('select close_month(%L, ''2026-03-01'')', :'cid'));
select t.as_user(:own); select close_month(:'cid', '2026-03-01');
select t.denied('sales are fixed', $$update sales_reports set gross_minor = 1 where period = '2026-03-01' and branch_id = 'eeee3333-2222-0000-0000-000000000001'$$);
select t.denied('so are payments', format($$insert into partner_payments(company_id, partner_id, amount_minor, received_on, recorded_by) values (%L, 'eeee3333-5555-0000-0000-000000000001', 5, '2026-03-31', %L)$$, :'cid', :own));
insert into sales_reports(company_id, branch_id, period, gross_minor, submitted_by) values (:'cid', 'eeee3333-2222-0000-0000-000000000001', '2026-04-01', 10, :own);
select t.denied('nothing moves into a closed month', $$update sales_reports set period = '2026-03-01' where period = '2026-04-01' and branch_id = 'eeee3333-2222-0000-0000-000000000001'$$);
select id as per from period_closes \gset
select t.denied('reopening needs a reason', format('select reopen_month(%L, '''')', :'per')); select reopen_month(:'per', 'Late report'); update sales_reports set note = 'late' where period = '2026-03-01'; select close_month(:'cid', '2026-03-01'); select t.check('both closes are on record', (select count(*) from period_closes) = 2);
select t.as_user(:out); select t.check('another company sees none', (select count(*) from period_closes) + (select count(*) from credit_notes) + (select count(*) from statement_disputes) + (select count(*) from supplier_returns) = 0);
-- Returns: 10 ordered at 5.00 and received
select t.as_user(null);
insert into suppliers(id, company_id, name) values ('eeee3333-9999-0000-0000-000000000001', :'cid', 'Cold'); insert into catalog_items(id, company_id, supplier_id, sku, name, unit_price_minor) values ('eeee3333-9999-0000-0000-000000000002', :'cid', 'eeee3333-9999-0000-0000-000000000001', 'ICE', 'Ice', 500);
insert into requisitions(id, company_id, branch_id, supplier_id, number, requester_id, total_minor, status) values ('eeee3333-9999-0000-0000-000000000003', :'cid', 'eeee3333-2222-0000-0000-000000000001', 'eeee3333-9999-0000-0000-000000000001', 'RQ1', :own, 5000, 'draft'); set session_replication_role = replica; update requisitions set status = 'approved' where number = 'RQ1' and company_id = :'cid'; set session_replication_role = origin;
insert into purchase_orders(id, company_id, branch_id, supplier_id, requisition_id, number, total_minor, status, created_by) values ('eeee3333-9999-0000-0000-000000000004', :'cid', 'eeee3333-2222-0000-0000-000000000001', 'eeee3333-9999-0000-0000-000000000001', 'eeee3333-9999-0000-0000-000000000003', 'PO1', 5000, 'sent', :own);
insert into po_lines(id, company_id, po_id, item_id, qty_ordered, unit_price_minor) values ('eeee3333-9999-0000-0000-000000000005', :'cid', 'eeee3333-9999-0000-0000-000000000004', 'eeee3333-9999-0000-0000-000000000002', 10, 500);
select t.as_user(:own); insert into goods_receipts(id, company_id, po_id, received_by) values ('eeee3333-9999-0000-0000-000000000006', :'cid', 'eeee3333-9999-0000-0000-000000000004', :own); insert into receipt_lines(company_id, receipt_id, po_line_id, qty_received) values (:'cid', 'eeee3333-9999-0000-0000-000000000006', 'eeee3333-9999-0000-0000-000000000005', 10);
select return_goods('eeee3333-9999-0000-0000-000000000005', 4, 'Melted');
select t.as_user(null); create function t.onhand() returns numeric language sql security definer as $$ select sum(qty) from public.stock_movements where item_id = 'eeee3333-9999-0000-0000-000000000002' $$; grant execute on function t.onhand() to public; select t.as_user(:own);
select t.check('stock falls', t.onhand() = 6); select t.check('and what may be paid', (select received_minor from order_match('eeee3333-9999-0000-0000-000000000004')) = 3000);
select t.denied('not more than is left', $$select return_goods('eeee3333-9999-0000-0000-000000000005', 7, 'Melted too')$$);
select t.as_user(:emp); select t.denied('staff can''t return goods', $$select return_goods('eeee3333-9999-0000-0000-000000000005', 1, 'Melted too')$$);
select t.as_user(:own); select settle_return((select id from supplier_returns), 'replaced', 'CN-9'); select t.check('a replacement brings both back', t.onhand() = 10 and (select received_minor from order_match('eeee3333-9999-0000-0000-000000000004')) = 5000);
select t.denied('settled once', 'select settle_return((select id from supplier_returns), ''credited'', '''')');
select t.check('supplier performance', (select orders = 1 and received = 10 and returned = 4 and open_returns = 0 from supplier_performance(:'cid')));
select t.as_user(null);
\echo month end tests passed
