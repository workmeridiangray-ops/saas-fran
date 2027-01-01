-- People limited to a branch: they can use what belongs to the whole company and everything at their branch, and nothing beyond it.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee3434-0000-0000-0000-000000000001'''
\set mgr '''eeee3434-0000-0000-0000-000000000002'''
\set emp '''eeee3434-0000-0000-0000-000000000003'''
\set far '''eeee3434-0000-0000-0000-000000000004'''
\set dep '''eeee3434-0000-0000-0000-000000000005'''
\set b1 '''eeee3434-2222-0000-0000-000000000001'''
\set b2 '''eeee3434-2222-0000-0000-000000000002'''
select t.as_user(:own); select create_company('Limited Co', 'limited-co') as cid \gset
insert into regions(id, company_id, name) values ('eeee3434-5555-0000-0000-000000000001', :'cid', 'North');
insert into branches(id, company_id, name, code, status, region_id) values (:b1, :'cid', 'Pier', 'P1', 'active', 'eeee3434-5555-0000-0000-000000000001'), (:b2, :'cid', 'Hill', 'H1', 'active', null);
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
select t.as_user(null);
insert into memberships(id, company_id, user_id, status, branch_ids, region_ids, approval_limit_minor) values
  ('eeee3434-3333-0000-0000-000000000002', :'cid', :mgr, 'active', array[:b1]::uuid[], '{}', 100000), ('eeee3434-3333-0000-0000-000000000003', :'cid', :emp, 'active', array[:b1]::uuid[], '{}', 0),
  ('eeee3434-3333-0000-0000-000000000004', :'cid', :far, 'active', array[:b2]::uuid[], '{}', 100000), ('eeee3434-3333-0000-0000-000000000005', :'cid', :dep, 'active', '{}', '{eeee3434-5555-0000-0000-000000000001}', 100000);
insert into membership_roles(membership_id, role_id, company_id) values ('eeee3434-3333-0000-0000-000000000002', :'rm', :'cid'), ('eeee3434-3333-0000-0000-000000000003', :'re', :'cid'), ('eeee3434-3333-0000-0000-000000000004', :'rm', :'cid'), ('eeee3434-3333-0000-0000-000000000005', :'rm', :'cid');
select t.as_user(:own);
insert into suppliers(id, company_id, name) values ('eeee3434-4444-0000-0000-000000000001', :'cid', 'Beans Ltd');
insert into catalog_items(id, company_id, supplier_id, sku, name, unit_price_minor) values ('eeee3434-4444-0000-0000-000000000002', :'cid', 'eeee3434-4444-0000-0000-000000000001', 'BEAN', 'Beans', 500);
insert into courses(id, company_id, title) values ('eeee3434-4444-0000-0000-000000000003', :'cid', 'Food safety');
insert into documents(id, company_id, title, created_by) values ('eeee3434-4444-0000-0000-000000000004', :'cid', 'Opening', :own);
insert into tasks(id, company_id, branch_id, title, created_by, assignee_id) values ('eeee3434-6666-0000-0000-000000000001', :'cid', :b1, 'Near', :own, :emp), ('eeee3434-6666-0000-0000-000000000002', :'cid', :b2, 'Far', :own, null);

select t.as_user(null); insert into profiles(id, display_name, email) values (:far, 'Fay', 'fay34@example.com') on conflict (id) do update set display_name = 'Fay';

-- The employee
select t.as_user(:emp);
select t.check('a limited employee sees courses and documents', (select count(*) from courses) = 1 and (select count(*) from documents) = 1);
select t.check('but not suppliers, rules or other people''s training', (select count(*) from suppliers) + (select count(*) from approval_rules) + (select count(*) from enrolments) = 0);
insert into leave_requests(company_id, user_id, from_date, to_date, kind) values (:'cid', :emp, current_date + 5, current_date + 6, 'annual');

select t.check('only people who can decide it are told', notify_managers(:'cid', :emp, 'people', 'approve', 'Leave request', '', '/roster') = 3);
select notify_role(:'cid', :'rm', 'Approval needed', '', '/approvals', :b1) as told \gset
select t.check('an approval goes to managers of that branch', :told = 2);

-- The manager of one branch
select t.as_user(:mgr);
select t.check('a limited manager sees suppliers, items, checklists and approval rules', (select count(*) from suppliers) = 1 and (select count(*) from catalog_items) = 1 and (select count(*) from checklist_templates) = 2 and (select count(*) from approval_rules) = 2 and (select count(*) from inspection_templates) = 1);
select t.check('and one branch''s tasks', (select string_agg(title, ',') from tasks) = 'Near');
insert into task_comments(company_id, task_id, author_id, body) values (:'cid', 'eeee3434-6666-0000-0000-000000000001', :mgr, 'On it');
select t.denied('no comments on another branch''s task', format($$insert into task_comments(company_id, task_id, author_id, body) values (%L, 'eeee3434-6666-0000-0000-000000000002', %L, 'Hi')$$, :'cid', :mgr));
select t.denied('company-wide records are changed by people with no limits', format($$insert into suppliers(company_id, name) values (%L, 'Mine')$$, :'cid'));
select t.denied('documents too', format($$insert into documents(company_id, title, created_by) values (%L, 'Mine', %L)$$, :'cid', :mgr));
insert into requisitions(id, company_id, branch_id, supplier_id, number, requester_id, total_minor, status) values ('eeee3434-7777-0000-0000-000000000001', :'cid', :b1, 'eeee3434-4444-0000-0000-000000000001', 'REQ-1', :mgr, 1000, 'draft');
insert into requisition_lines(company_id, requisition_id, item_id, qty, unit_price_minor) values (:'cid', 'eeee3434-7777-0000-0000-000000000001', 'eeee3434-4444-0000-0000-000000000002', 2, 500);
select t.check('can ask for goods, line by line', (select count(*) from requisition_lines) = 1);
select t.denied('not for another branch', format($$insert into requisitions(company_id, branch_id, supplier_id, number, requester_id, total_minor, status) values (%L, 'eeee3434-2222-0000-0000-000000000002', 'eeee3434-4444-0000-0000-000000000001', 'REQ-2', %L, 1000, 'draft')$$, :'cid', :mgr));
select t.check('sees the leave of their own team', (select count(*) from leave_requests) = 1);
update leave_requests set status = 'approved', decided_by = :mgr; select t.check('and decides it', (select status from leave_requests) = 'approved');
select t.as_user(:far); select t.check('another branch''s manager isn''t told', (select count(*) from notifications) = 0); select t.check('another branch''s manager sees neither the leave nor the order', (select count(*) from leave_requests) + (select count(*) from requisitions) + (select count(*) from requisition_lines) + (select count(*) from task_comments) = 0);
select t.as_user(:dep); select t.check('the region''s manager sees the team below', (select count(*) from leave_requests) = 1);

-- Approvals
select t.as_user(null);
insert into approval_requests(id, company_id, branch_id, kind, subject_id, title, amount_minor, requester_id, steps) values
  ('eeee3434-8888-0000-0000-000000000001', :'cid', :b1, 'other', gen_random_uuid(), 'Near one', 5000, :emp, '[{"label":"Any"}]'), ('eeee3434-8888-0000-0000-000000000002', :'cid', :b2, 'other', gen_random_uuid(), 'Far one', 5000, :emp, '[{"label":"Any"}]');
create function t.say_yes(c text, who text, r text) returns text language sql as $$ select format('insert into approval_decisions(company_id, request_id, step, decided_by, outcome) values (%L, %L, 0, %L, ''approved'')', c, r, who) $$;
grant execute on all functions in schema t to public;
select t.as_user(:mgr);
select t.denied('a manager doesn''t approve for another branch', t.say_yes(:'cid', :mgr, 'eeee3434-8888-0000-0000-000000000002'));
insert into approval_decisions(company_id, request_id, step, decided_by, outcome) values (:'cid', 'eeee3434-8888-0000-0000-000000000001', 0, :mgr, 'approved');
select t.check('but does for their own', (select status from approval_requests where id = 'eeee3434-8888-0000-0000-000000000001') = 'approved' and (select count(*) from approval_requests) = 1);
select t.as_user(:emp); select t.check('whoever asked can follow their request', (select count(*) from approval_requests) = 2);
select t.as_user(:far); select cover_approvals(:'cid', :mgr, app.today(:'cid'), app.today(:'cid') + 3, 'Away') as cov \gset
select t.as_user(:mgr); select t.check('covering for another branch shows that branch''s requests', (select count(*) from approval_requests where title = 'Far one') = 1);
insert into approval_decisions(company_id, request_id, step, decided_by, outcome) values (:'cid', 'eeee3434-8888-0000-0000-000000000002', 0, :mgr, 'approved');
select t.check('and lets them decide in that person''s place', (select on_behalf_of from approval_decisions where request_id = 'eeee3434-8888-0000-0000-000000000002') = :far);
select t.as_user(null); select 'limited staff tests passed' as result;
