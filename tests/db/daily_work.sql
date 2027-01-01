-- Task dependencies, approval cover, handover, branch details, muted notifications: who may do what.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee3232-0000-0000-0000-000000000001'''
\set mgr '''eeee3232-0000-0000-0000-000000000002'''
\set dep '''eeee3232-0000-0000-0000-000000000003'''
\set emp '''eeee3232-0000-0000-0000-000000000004'''
\set out '''eeee3232-0000-0000-0000-000000000005'''
select t.as_user(:own); select create_company('Daily Co', 'daily-co') as cid \gset
insert into regions(id, company_id, name) values ('eeee3232-5555-0000-0000-000000000001', :'cid', 'North'); insert into regions(id, company_id, name, parent_region_id) values ('eeee3232-5555-0000-0000-000000000002', :'cid', 'North coast', 'eeee3232-5555-0000-0000-000000000001');
insert into branches(id, company_id, name, code, status, region_id) values ('eeee3232-2222-0000-0000-000000000001', :'cid', 'Pier', 'P1', 'active', 'eeee3232-5555-0000-0000-000000000002'), ('eeee3232-2222-0000-0000-000000000002', :'cid', 'Hill', 'H1', 'active', null);
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
select id as rf from roles where company_id = :'cid' and name = 'Finance' \gset
select t.as_user(null);
insert into memberships(id, company_id, user_id, status, branch_ids, region_ids, approval_limit_minor) values ('eeee3232-3333-0000-0000-000000000002', :'cid', :mgr, 'active', '{}', '{eeee3232-5555-0000-0000-000000000001}', 100000), ('eeee3232-3333-0000-0000-000000000003', :'cid', :dep, 'active', '{}', '{}', 0), ('eeee3232-3333-0000-0000-000000000004', :'cid', :emp, 'active', '{eeee3232-2222-0000-0000-000000000001}', '{}', null);
insert into membership_roles(membership_id, role_id, company_id) values ('eeee3232-3333-0000-0000-000000000002', :'rm', :'cid'), ('eeee3232-3333-0000-0000-000000000003', :'rf', :'cid'), ('eeee3232-3333-0000-0000-000000000004', :'re', :'cid');
insert into profiles(id, display_name, email) values (:mgr, 'Mo Manager', 'mo@example.com') on conflict do nothing;
-- Scope: a region covers the regions under it
select t.check('a region manager covers a branch in a region below', app.member_covers(:'cid', :mgr, 'eeee3232-2222-0000-0000-000000000001') and not app.member_covers(:'cid', :mgr, 'eeee3232-2222-0000-0000-000000000002'));
select t.check('whole-company people cover everything, others nothing company-wide', app.member_covers(:'cid', :dep, null) and not app.member_covers(:'cid', :emp, null) and not app.member_covers(:'cid', :out, null));
-- Dependencies
select t.as_user(:own);
insert into tasks(id, company_id, branch_id, title, assignee_id, created_by) values ('eeee3232-4444-0000-0000-000000000001', :'cid', 'eeee3232-2222-0000-0000-000000000001', 'Order paint', null, :own), ('eeee3232-4444-0000-0000-000000000002', :'cid', 'eeee3232-2222-0000-0000-000000000001', 'Paint wall', :emp, :own), ('eeee3232-4444-0000-0000-000000000003', :'cid', null, 'Hang sign', null, :own);
insert into task_needs(company_id, task_id, needs_id) values (:'cid', 'eeee3232-4444-0000-0000-000000000002', 'eeee3232-4444-0000-0000-000000000001'), (:'cid', 'eeee3232-4444-0000-0000-000000000003', 'eeee3232-4444-0000-0000-000000000002');
select t.denied('no circles, even long ones', format($$insert into task_needs(company_id, task_id, needs_id) values (%L, 'eeee3232-4444-0000-0000-000000000001', 'eeee3232-4444-0000-0000-000000000003')$$, :'cid'));
select t.denied('a waiting task can''t be finished', $$update tasks set status = 'done' where id = 'eeee3232-4444-0000-0000-000000000002'$$);
update tasks set status = 'done' where id = 'eeee3232-4444-0000-0000-000000000001';
select t.as_user(:emp); select t.check('the next person is told', (select count(*) from notifications where title = 'Ready to start: Paint wall') = 1);
update tasks set status = 'done' where id = 'eeee3232-4444-0000-0000-000000000002'; select t.check('and can now finish', (select status from tasks where id = 'eeee3232-4444-0000-0000-000000000002') = 'done');
-- Approval cover. The manager (limit 1,000.00, North only) is away; the deputy has a finance role and a limit of nothing.
select t.as_user(null);
insert into approval_requests(id, company_id, branch_id, kind, subject_id, title, amount_minor, requester_id, steps) select ('eeee3232-6666-0000-0000-00000000000' || n)::uuid, :'cid', ('eeee3232-2222-0000-0000-00000000000' || b)::uuid, 'other', gen_random_uuid(), 'Request ' || n, amt, who::uuid, jsonb_build_array(jsonb_build_object('role_id', :'rm', 'label', 'Branch manager'))
  from (values (1, 1, 50000, 'eeee3232-0000-0000-0000-000000000004'), (2, 1, 200000, 'eeee3232-0000-0000-0000-000000000004'), (3, 2, 50000, 'eeee3232-0000-0000-0000-000000000004'), (4, 1, 50000, 'eeee3232-0000-0000-0000-000000000002'), (5, 1, 50000, 'eeee3232-0000-0000-0000-000000000004')) v(n, b, amt, who);
create function t.decide(c text, who text, n int) returns text language sql as $$ select format('insert into approval_decisions(company_id, request_id, step, decided_by, outcome) values (%L, %L, 0, %L, ''approved'')', c, 'eeee3232-6666-0000-0000-00000000000' || n, who) $$; grant execute on function t.decide(text, text, int) to public;
select t.as_user(:dep); select t.denied('the deputy can''t decide without cover', t.decide(:'cid', :dep, 1));
select t.as_user(:emp); select t.denied('someone who can''t approve can''t hand anything over', format('select cover_approvals(%L, %L, app.today(%L), app.today(%L), '''')', :'cid', :dep, :'cid', :'cid'));
select t.denied('nobody arranges it directly', format('insert into approval_cover(company_id, from_user, to_user, from_date, to_date) values (%L, %L, %L, current_date, current_date)', :'cid', :mgr, :emp));
select t.as_user(:mgr); select t.denied('nor to someone who can''t approve', format('select cover_approvals(%L, %L, app.today(%L), app.today(%L), '''')', :'cid', :emp, :'cid', :'cid'));
select cover_approvals(:'cid', :dep, app.today(:'cid'), app.today(:'cid') + 7, 'Beach') as cov \gset
select t.denied('not twice for the same days', format('select cover_approvals(%L, %L, app.today(%L) + 3, app.today(%L) + 9, '''')', :'cid', :own, :'cid', :'cid'));
select t.as_user(:dep); select t.check('the deputy is told', (select count(*) from notifications where title like 'You cover approvals for%') = 1);
insert into approval_decisions(company_id, request_id, step, decided_by, outcome, on_behalf_of) values (:'cid', 'eeee3232-6666-0000-0000-000000000001', 0, :dep, 'approved', :own);
select t.check('the record names the absent person, not whoever the caller claims', (select on_behalf_of from approval_decisions where request_id = 'eeee3232-6666-0000-0000-000000000001') = :mgr);
select t.denied('never above the absent person''s limit', t.decide(:'cid', :dep, 2)); select t.denied('nor outside their branches', t.decide(:'cid', :dep, 3)); select t.denied('nor their own request', t.decide(:'cid', :dep, 4));
select end_cover(:'cov'); select t.denied('and not once it has ended', t.decide(:'cid', :dep, 5));
-- Handover
select t.as_user(:emp); insert into handover_notes(company_id, branch_id, body, author_id) values (:'cid', 'eeee3232-2222-0000-0000-000000000001', 'Freezer is noisy', :emp);
select t.denied('not at a branch they don''t work at', format($$insert into handover_notes(company_id, branch_id, body, author_id) values (%L, 'eeee3232-2222-0000-0000-000000000002', 'Hello there', %L)$$, :'cid', :emp));
select t.denied('nor in someone else''s name', format($$insert into handover_notes(company_id, branch_id, body, author_id) values (%L, 'eeee3232-2222-0000-0000-000000000001', 'Hello there', %L)$$, :'cid', :mgr));
select t.check('my branches', (select string_agg(name, ',') from my_branches(:'cid')) = 'Pier');
select t.as_user(:mgr); select t.check('the region manager reads it', (select count(*) from handover_notes) = 1); insert into handover_reads(company_id, note_id, user_id) select company_id, id, :mgr from handover_notes;
select t.as_user(:out); select t.check('another company sees none', (select count(*) from handover_notes) + (select count(*) from handover_reads) + (select count(*) from my_branches(:'cid')) + (select count(*) from approval_cover) = 0);
-- Branch details and branding
select t.as_user(:emp); select t.denied('staff don''t set targets', format($$insert into branch_targets values (%L, 'eeee3232-2222-0000-0000-000000000001', '2026-06-01', 100)$$, :'cid')); select t.denied('nor the logo', format($$insert into company_branding(company_id, colour) values (%L, '#112233')$$, :'cid'));
select t.as_user(:mgr); insert into branch_targets values (:'cid', 'eeee3232-2222-0000-0000-000000000001', '2026-06-01', 100); select t.denied('a manager only for their own branches', format($$insert into branch_targets values (%L, 'eeee3232-2222-0000-0000-000000000002', '2026-06-01', 100)$$, :'cid'));
-- Muted notifications
select t.as_user(:emp); insert into notification_mutes(company_id, user_id, area) values (:'cid', :emp, 'announcements'); select t.denied('nobody mutes for others', format($$insert into notification_mutes(company_id, user_id, area) values (%L, %L, 'tasks')$$, :'cid', :mgr));
select t.denied('favourites stay inside the app', format($$insert into favourites(company_id, user_id, href, label) values (%L, %L, '//evil.example', 'x')$$, :'cid', :emp));
select t.as_user(:own); select announce(:'cid', 'North only', '', '{eeee3232-2222-0000-0000-000000000001}', app.today(:'cid'));
select t.as_user(:emp); select t.check('muted', (select count(*) from notifications where href = '/announcements') = 0); select t.as_user(:mgr); select t.check('but the region manager is told', (select count(*) from notifications where href = '/announcements') = 1);
select t.as_user(null);
\echo daily work tests passed
