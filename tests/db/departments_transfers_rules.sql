-- Departments, approval rules by place, ticket categories, stock transfers, follow-up inspections, training by role, billing contacts.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee4141-0000-0000-0000-000000000001'''
\set kit '''eeee4141-0000-0000-0000-000000000002'''
\set emp '''eeee4141-0000-0000-0000-000000000003'''
\set out '''eeee4141-0000-0000-0000-000000000004'''
\set mb2 '''eeee4141-0000-0000-0000-000000000005'''
\set b1 '''eeee4141-2222-0000-0000-000000000001'''
\set b2 '''eeee4141-2222-0000-0000-000000000002'''
\set dk '''eeee4141-7777-0000-0000-000000000001'''
\set df '''eeee4141-7777-0000-0000-000000000002'''
select t.as_user(null);
insert into profiles(id, email) select v, v || '@t.test' from unnest(array[:own, :kit, :emp, :out, :mb2]::uuid[]) v on conflict do nothing;
select t.as_user(:own); select create_company('Dept Co', 'dept-co-41') as cid \gset
insert into branches(id, company_id, name, code, status) values (:b1, :'cid', 'Pier', 'P1', 'active'), (:b2, :'cid', 'Hill', 'H1', 'active');
insert into departments(id, company_id, name) values (:dk, :'cid', 'Kitchen'), (:df, :'cid', 'Front');
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
insert into roles(id, company_id, name, grants) values ('eeee4141-4444-0000-0000-000000000001', :'cid', 'Head', '[{"resource":"tasks","actions":"*"},{"resource":"tickets","actions":"*"},{"resource":"purchasing","actions":"*"},{"resource":"approvals","actions":["view","approve"]},{"resource":"inspections","actions":["view"]}]');
select t.as_user(null);
insert into memberships(id, company_id, user_id, status, department_ids, approval_limit_minor) values ('eeee4141-3333-0000-0000-000000000002', :'cid', :kit, 'active', array[:dk]::uuid[], 999999999);
insert into memberships(id, company_id, user_id, status, branch_ids) values ('eeee4141-3333-0000-0000-000000000003', :'cid', :emp, 'active', array[:b1]::uuid[]), ('eeee4141-3333-0000-0000-000000000005', :'cid', :mb2, 'active', array[:b2]::uuid[]);
insert into membership_roles(membership_id, role_id, company_id) values ('eeee4141-3333-0000-0000-000000000002', 'eeee4141-4444-0000-0000-000000000001', :'cid'), ('eeee4141-3333-0000-0000-000000000003', :'re', :'cid'), ('eeee4141-3333-0000-0000-000000000005', :'rm', :'cid');

-- Departments limit work that has one, and nothing else
select t.as_user(:own);
insert into tasks(id, company_id, branch_id, title, created_by, department_id) values ('eeee4141-5555-0000-0000-000000000001', :'cid', :b1, 'Clean grill', :own, :dk), ('eeee4141-5555-0000-0000-000000000002', :'cid', :b1, 'Polish door', :own, :df), ('eeee4141-5555-0000-0000-000000000003', :'cid', :b1, 'Anyone', :own, null);
insert into tasks(id, company_id, branch_id, title, created_by, department_id, assignee_id) values ('eeee4141-5555-0000-0000-000000000004', :'cid', :b1, 'Carry tables', :own, :df, :kit);
select t.denied('a department of another company can''t be used', format('insert into tasks(company_id, title, created_by, department_id) values (%L, ''x'', %L, gen_random_uuid())', :'cid', :own));
select t.as_user(:kit);
select t.check('a head sees their department''s tasks and ones given to them', (select string_agg(title, ',' order by title) from tasks where company_id = :'cid') = 'Carry tables,Clean grill');
update tasks set priority = 'high' where id = 'eeee4141-5555-0000-0000-000000000002'; select t.as_user(:own); select t.check('and can''t change another department''s', (select priority from tasks where id = 'eeee4141-5555-0000-0000-000000000002') = 'normal'); select t.as_user(:kit);
select t.check('the limit leaves other areas to the role', app.has_perm(:'cid', 'inspections', 'view') and not app.has_perm(:'cid', 'tasks', 'view'));
select t.check('a head can raise a ticket for another department and still see it', (select count(*) from departments where company_id = :'cid') = 2);
insert into tickets(id, company_id, branch_id, number, kind, title, created_by, department_id) values ('eeee4141-6666-0000-0000-000000000001', :'cid', :b1, 'X-1', 'internal', 'Broken lamp', :kit, :df);
select t.check('seen by the person who raised it', (select count(*) from tickets where company_id = :'cid') = 1);
select t.as_user(:emp); select t.check('staff can read department names', (select count(*) from departments where company_id = :'cid') = 2); select t.as_user(:out); select t.check('strangers can''t', (select count(*) from departments where company_id = :'cid') = 0);

-- A request, its approval and its order carry the department
select t.as_user(:own);
insert into suppliers(id, company_id, name) values ('eeee4141-8888-0000-0000-000000000001', :'cid', 'Supply'); insert into catalog_items(id, company_id, supplier_id, sku, name, unit_price_minor) values ('eeee4141-8888-0000-0000-000000000002', :'cid', 'eeee4141-8888-0000-0000-000000000001', 'S1', 'Pan', 500);
insert into requisitions(id, company_id, branch_id, supplier_id, number, requester_id, status, total_minor, department_id) values ('eeee4141-8888-0000-0000-000000000003', :'cid', :b1, 'eeee4141-8888-0000-0000-000000000001', 'R1', :own, 'draft', 500, :df), ('eeee4141-8888-0000-0000-000000000004', :'cid', :b1, 'eeee4141-8888-0000-0000-000000000001', 'R2', :own, 'draft', 500, :dk);
insert into approval_requests(id, company_id, branch_id, kind, subject_id, title, amount_minor, requester_id, steps) values ('eeee4141-9999-0000-0000-000000000001', :'cid', :b1, 'purchase', 'eeee4141-8888-0000-0000-000000000003', 'Front', 500, :own, '[{"role_id":"eeee4141-4444-0000-0000-000000000001","label":"Head"}]'), ('eeee4141-9999-0000-0000-000000000002', :'cid', :b1, 'purchase', 'eeee4141-8888-0000-0000-000000000004', 'Kitchen', 500, :own, '[{"role_id":"eeee4141-4444-0000-0000-000000000001","label":"Head"}]');
update requisitions set status = 'submitted' where company_id = :'cid';
select t.check('the approval takes the request''s department', (select department_id from approval_requests where id = 'eeee4141-9999-0000-0000-000000000001') = :df);
select t.denied('and keeps it', 'update approval_requests set department_id = null where id = ''eeee4141-9999-0000-0000-000000000001''');
select t.as_user(:kit);
select t.check('a head sees only their department''s requests', (select string_agg(title, ',') from approval_requests where company_id = :'cid') = 'Kitchen');
select t.denied('and can''t decide another department''s', format('insert into approval_decisions(company_id, request_id, step, decided_by, outcome) values (%L, ''eeee4141-9999-0000-0000-000000000001'', 0, %L, ''approved'')', :'cid', :kit));
insert into approval_decisions(company_id, request_id, step, decided_by, outcome) values (:'cid', 'eeee4141-9999-0000-0000-000000000002', 0, :kit, 'approved');
select t.check('but decides their own', (select status from requisitions where id = 'eeee4141-8888-0000-0000-000000000004') = 'approved');
insert into purchase_orders(company_id, branch_id, supplier_id, requisition_id, number, total_minor, created_by) values (:'cid', :b1, 'eeee4141-8888-0000-0000-000000000001', 'eeee4141-8888-0000-0000-000000000004', 'P1', 500, :kit);
select t.check('the order carries it too', (select department_id from purchase_orders where company_id = :'cid') = :dk);

-- Ticket categories
select t.as_user(:emp); select t.denied('staff can''t set categories', format('insert into ticket_categories(company_id, name) values (%L, ''Nope'')', :'cid'));
select t.as_user(:own); insert into ticket_categories(company_id, name, department_id, assignee_id) values (:'cid', 'Fryer', :dk, null), (:'cid', 'Till', null, :mb2);
select t.denied('one of each name', format('insert into ticket_categories(company_id, name) values (%L, ''fryer'')', :'cid')); select t.denied('only people who work here', format('insert into ticket_categories(company_id, name, assignee_id) values (%L, ''Other'', %L)', :'cid', :out));
insert into tickets(id, company_id, branch_id, number, kind, category, title, created_by) values ('eeee4141-6666-0000-0000-000000000002', :'cid', :b1, 'X-2', 'internal', ' fryer', 'Fryer cold', :own), ('eeee4141-6666-0000-0000-000000000003', :'cid', :b1, 'X-3', 'internal', 'Till', 'Till stuck', :own), ('eeee4141-6666-0000-0000-000000000004', :'cid', :b2, 'X-4', 'internal', 'Till', 'Till stuck', :own);
select t.check('the category picks the department', (select department_id = :dk and category = 'Fryer' from tickets where number = 'X-2' and company_id = :'cid'));
select t.check('its person is used only where they work', (select assignee_id is null from tickets where number = 'X-3' and company_id = :'cid') and (select assignee_id = :mb2 from tickets where number = 'X-4' and company_id = :'cid'));
select t.as_user(null); select t.check('the head of that department is told', (select count(*) from notifications where user_id = :kit and title = 'Ticket for your department: Fryer cold') = 1);
select t.as_user(:own); update tickets set assignee_id = :mb2 where number = 'X-3' and company_id = :'cid'; select set_config('app.bulk', '1', false); update tickets set assignee_id = :kit where number = 'X-3' and company_id = :'cid'; select set_config('app.bulk', '', false);
select t.as_user(null); select t.check('someone given a ticket is told, but not once for each when several are given at once', (select count(*) from notifications where user_id = :mb2 and title = 'Ticket for you: Till stuck') = 2 and not exists (select 1 from notifications where user_id = :kit and title = 'Ticket for you: Till stuck'));

-- Transfers
select t.as_user(:mb2); select t.denied('half a transfer can''t be written by hand', format('insert into stock_movements(company_id, branch_id, item_id, qty, kind) values (%L, %L, ''eeee4141-8888-0000-0000-000000000002'', 99, ''transfer_in'')', :'cid', :b2));
select t.as_user(:own); select record_count(:b1, 'eeee4141-8888-0000-0000-000000000002', 10, 'first count');
select transfer_stock(:b1, :b2, 'eeee4141-8888-0000-0000-000000000002', 6, 'for Hill') as tr1 \gset
select transfer_stock(:b1, :b2, 'eeee4141-8888-0000-0000-000000000002', 2, '') as tr2 \gset
select t.as_user(:emp); select t.denied('the wrong branch can''t receive it', format('select receive_transfer(%L, 6)', :'tr1'));
select t.as_user(:mb2); select t.denied('receiving says what happened to the rest', format('select receive_transfer(%L, 5)', :'tr1')); select t.denied('nor more than was sent', format('select receive_transfer(%L, 7, ''extra'')', :'tr1')); select t.denied('the receiving branch can''t cancel it', format('select cancel_transfer(%L, ''no thanks'')', :'tr1'));
select receive_transfer(:'tr1', 5, 'one broken'); select t.denied('a transfer is received once', format('select receive_transfer(%L, 6)', :'tr1'));
select t.check('what arrived is there', (select qty from stock_levels where branch_id = :b2) = 5);
select t.as_user(:own); select cancel_transfer(:'tr2', 'van broke down'); select t.check('a cancelled transfer goes back', (select qty from stock_levels where branch_id = :b1) = 4);
select t.as_user(:out); select t.check('strangers see no transfers or places', (select count(*) from stock_transfers) + (select count(*) from transfer_places(:'cid')) = 0);

-- Follow-up inspections
select t.as_user(:own); select id as tid from inspection_templates where company_id = :'cid' and status = 'active' limit 1 \gset
select t.as_user(null); insert into inspections(id, company_id, branch_id, template_id, inspector_id, status, scheduled_for, completed_at, score) values ('eeee4141-aaaa-0000-0000-000000000001', :'cid', :b1, :'tid', :own, 'completed', current_date, now(), 50);
select t.as_user(:own); select t.denied('a follow-up is at the same branch', format('insert into inspections(company_id, branch_id, template_id, inspector_id, scheduled_for, follows) values (%L, %L, %L, %L, current_date, ''eeee4141-aaaa-0000-0000-000000000001'')', :'cid', :b2, :'tid', :own));
insert into inspections(company_id, branch_id, template_id, inspector_id, scheduled_for, follows) values (:'cid', :b1, :'tid', :own, current_date, 'eeee4141-aaaa-0000-0000-000000000001');
select t.denied('one follow-up waits at a time', format('insert into inspections(company_id, branch_id, template_id, inspector_id, scheduled_for, follows) values (%L, %L, %L, %L, current_date, ''eeee4141-aaaa-0000-0000-000000000001'')', :'cid', :b1, :'tid', :own));

-- Training by role
insert into courses(id, company_id, title, lesson, pass_mark, max_attempts, questions) values ('eeee4141-bbbb-0000-0000-000000000001', :'cid', 'Hygiene', 'Wash', 80, 3, '[{"q":"a","options":["x","y"],"answer":0}]');
insert into course_rules(company_id, course_id, role_ids, due_days) values (:'cid', 'eeee4141-bbbb-0000-0000-000000000001', array[:'re']::uuid[], 7);
select t.as_user(null); select t.check('people already in the role get it, with a date', (select string_agg(user_id::text, ',') = :emp and min(due_on) = app.today(:'cid') + 7 from enrolments where course_id = 'eeee4141-bbbb-0000-0000-000000000001'));
insert into memberships(id, company_id, user_id, status) values ('eeee4141-3333-0000-0000-000000000004', :'cid', :out, 'active'); insert into membership_roles(membership_id, role_id, company_id) values ('eeee4141-3333-0000-0000-000000000004', :'re', :'cid');
select t.check('someone who joins later gets it too', exists (select 1 from enrolments where user_id = :out and course_id = 'eeee4141-bbbb-0000-0000-000000000001'));
update enrolments set status = 'passed', score = 90, expires_at = now() - interval '1 day' where user_id = :emp; update enrolments set status = 'passed', score = 90, expires_at = now() + interval '1 day' where user_id = :out; select app.run_training();
select t.check('a pass that ran out is given again; a current one is not', (select status from enrolments where user_id = :emp and company_id = :'cid') = 'assigned' and (select status from enrolments where user_id = :out and company_id = :'cid') = 'passed');
update enrolments set due_on = app.today(:'cid') + 1, reminded_at = null where user_id = :emp; select app.run_training(); select app.run_training();
select t.check('one reminder before it is due', (select count(*) from notifications where user_id = :emp and title = 'Training due soon') = 1);
select t.as_user(:emp); select t.denied('staff can''t set rules', format('insert into course_rules(company_id, course_id) values (%L, ''eeee4141-bbbb-0000-0000-000000000001'')', :'cid')); select t.denied('nor run them', 'select app.run_training()');

-- Billing contacts
select t.denied('staff can''t choose who gets invoices', format('select set_billing_contacts(%L, array[''me@t.test''])', :'cid')); select t.denied('nor read the invoice queue', 'select * from app.take_invoice_mail()');
select t.as_user(:own); select t.denied('addresses are checked', format('select set_billing_contacts(%L, array[''nonsense''])', :'cid')); select set_billing_contacts(:'cid', array['books@t.test', 'boss@t.test']);
select t.as_user(null); update subscriptions set current_period_end = now() - interval '1 minute' where company_id = :'cid'; select app.run_renewals();
select t.check('an invoice is taken once, for both contacts', (select count(*) = 1 and min(kind) = 'invoice' and min(cardinality(recipients)) = 2 from app.take_invoice_mail() where company = 'Dept Co'));
select t.check('and not again', not exists (select 1 from app.take_invoice_mail() where company = 'Dept Co'));
update platform_invoices set due_at = now() - interval '1 hour' where company_id = :'cid'; select t.check('late once', (select min(kind) from app.take_invoice_mail() where company = 'Dept Co') = 'late' and not exists (select 1 from app.take_invoice_mail() where company = 'Dept Co'));
select app.mark_invoice_paid((select id from platform_invoices where company_id = :'cid'), now()); select t.check('then a receipt', (select min(kind) from app.take_invoice_mail() where company = 'Dept Co') = 'receipt');
select 'departments, transfers and rules tests passed' as result;
