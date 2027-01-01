-- Checklists and forms a company writes, repeating inspections, asking to join, owner access, skills, starter forms, saved views.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee4040-0000-0000-0000-000000000001'''
\set mgr '''eeee4040-0000-0000-0000-000000000002'''
\set emp '''eeee4040-0000-0000-0000-000000000003'''
\set out '''eeee4040-0000-0000-0000-000000000004'''
\set adm '''eeee4040-0000-0000-0000-000000000005'''
\set b1 '''eeee4040-2222-0000-0000-000000000001'''
\set b2 '''eeee4040-2222-0000-0000-000000000002'''
select t.as_user(null);
insert into profiles(id, email) select v, v || '@t.test' from unnest(array[:own, :mgr, :emp, :out, :adm]::uuid[]) v on conflict do nothing;
select t.as_user(:own); select create_company('Build Co', 'build-co-40') as cid \gset
insert into branches(id, company_id, name, code, status) values (:b1, :'cid', 'Pier', 'P1', 'active'), (:b2, :'cid', 'Hill', 'H1', 'active');
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
select id as ro from roles where company_id = :'cid' and grants @> '[{"resource":"*","actions":"*"}]' limit 1 \gset
insert into roles(id, company_id, name, grants) values ('eeee4040-4444-0000-0000-000000000001', :'cid', 'Inviter', '[{"resource":"users","actions":["view","create","edit"]},{"resource":"roles","actions":["view","create","edit"]}]');
select t.as_user(null);
insert into memberships(id, company_id, user_id, status) values ('eeee4040-3333-0000-0000-000000000002', :'cid', :mgr, 'active'), ('eeee4040-3333-0000-0000-000000000003', :'cid', :emp, 'active'), ('eeee4040-3333-0000-0000-000000000005', :'cid', :adm, 'active');
insert into membership_roles(membership_id, role_id, company_id) values ('eeee4040-3333-0000-0000-000000000002', :'rm', :'cid'), ('eeee4040-3333-0000-0000-000000000003', :'re', :'cid'), ('eeee4040-3333-0000-0000-000000000005', 'eeee4040-4444-0000-0000-000000000001', :'cid');
update memberships set branch_ids = array[:b1]::uuid[] where id = 'eeee4040-3333-0000-0000-000000000002'; update memberships set branch_ids = array[:b1]::uuid[] where id = 'eeee4040-3333-0000-0000-000000000003';
update branches set created_at = now() - interval '20 days' where company_id = :'cid'; update checklist_templates set status = 'archived' where company_id = :'cid';
-- Checklists
select t.as_user(:own);
insert into checklist_templates(id, company_id, name, kind, items, branch_ids) values ('eeee4040-5555-0000-0000-000000000001', :'cid', 'Opening', 'opening', '[{"id":"i1","text":"Lights","required":true}]', array[:b1]::uuid[]);
select t.denied('one active checklist per name', format('insert into checklist_templates(company_id, name, kind, items) values (%L, ''OPENING'', ''opening'', ''[{"id":"i1","text":"x","required":true}]'')', :'cid'));
select t.denied('questions stay as published', 'update checklist_templates set items = ''[{"id":"i1","text":"Other","required":true}]'' where id = ''eeee4040-5555-0000-0000-000000000001''');
select t.as_user(:mgr); select t.denied('a branch manager can''t write the company''s checklists', format('insert into checklist_templates(company_id, name, kind, items) values (%L, ''Mine'', ''opening'', ''[{"id":"i1","text":"x","required":true}]'')', :'cid'));
select t.as_user(null); update checklist_templates set created_at = now() - interval '5 days' where id = 'eeee4040-5555-0000-0000-000000000001'; select t.as_user(:own);
select t.check('due at the branch it is for, on each day since it was written', (select count(*) = 6 and count(distinct branch_id) = 1 from checklists_due(:'cid', app.today(:'cid') - 10, app.today(:'cid'))));
update checklist_templates set status = 'archived' where id = 'eeee4040-5555-0000-0000-000000000001';
select t.check('a retired one is not due', (select count(*) from checklists_due(:'cid', app.today(:'cid') - 10, app.today(:'cid'))) = 0);
select t.as_user(:out); select t.check('strangers see nothing due', (select count(*) from checklists_due(:'cid', current_date - 10, current_date)) = 0);
-- Repeating inspections
select t.check('a month from the 31st stays at month ends', app.next_visit('month', '2027-01-31', '2027-01-31') = '2027-02-28' and app.next_visit('month', '2027-01-31', '2027-02-28') = '2027-03-31' and app.next_visit('quarter', '2027-01-15', '2027-01-15') = '2027-04-15');
select t.as_user(:own); select id as tid from inspection_templates where company_id = :'cid' and status = 'active' limit 1 \gset
insert into inspection_schedules(id, company_id, branch_id, template_id, inspector_id, every, start_on, next_on, notice_days, created_by) values ('eeee4040-6666-0000-0000-000000000001', :'cid', :b1, :'tid', :mgr, 'month', app.today(:'cid'), app.today(:'cid'), 7, :own);
select t.denied('people can''t run the planner', 'select app.run_inspection_schedules()');
select t.as_user(:emp); select t.denied('staff can''t set one up', format('insert into inspection_schedules(company_id, branch_id, template_id, inspector_id, every, start_on, next_on, created_by) values (%L, %L, %L, %L, ''week'', current_date, current_date, %L)', :'cid', :b1, :'tid', :emp, :emp));
select t.as_user(null); select app.run_inspection_schedules(); select app.run_inspection_schedules();
select t.check('planned once, and the next date moved on', (select count(*) from inspections where schedule_id = 'eeee4040-6666-0000-0000-000000000001') = 1 and (select next_on > app.today(company_id) + 20 from inspection_schedules where id = 'eeee4040-6666-0000-0000-000000000001'));
update inspection_schedules set next_on = app.today(company_id) - 70, start_on = app.today(company_id) - 100 where id = 'eeee4040-6666-0000-0000-000000000001'; select app.run_inspection_schedules();
select t.check('after an outage only the latest visit is written', (select count(*) from inspections where schedule_id = 'eeee4040-6666-0000-0000-000000000001') <= 3 and (select next_on >= app.today(company_id) from inspection_schedules where id = 'eeee4040-6666-0000-0000-000000000001'));
-- Asking to join
select t.as_user(:emp); select t.denied('staff can''t make a code', format('select set_join_code(%L, true)', :'cid')); select t.check('nor read one', (select count(*) from join_codes) = 0);
select t.as_user(:own); select set_join_code(:'cid', true) as code \gset
select t.as_user(:emp); select t.check('a member is told so', ask_to_join(:'code', '') = 'member');
select t.as_user(:out); select t.check('a wrong code says nothing', ask_to_join('AAAABBBBCCCC', '') = 'unknown'); select t.check('sent, however it was typed', ask_to_join(lower(substr(:'code', 1, 4) || '-' || substr(:'code', 5)), 'Night shift') = 'sent'); select t.check('once', ask_to_join(:'code', '') = 'waiting');
select t.check('asking opens nothing', (select count(*) from branches where company_id = :'cid') = 0 and (select count(*) from join_queue(:'cid')) = 0); select t.check('they see their own request', (select status from my_join_requests()) = 'pending');
select t.as_user(:emp); select t.check('staff don''t see who asked', (select count(*) from join_queue(:'cid')) = 0);
select t.as_user(:own); select t.check('the owner does, and was told', (select note from join_queue(:'cid')) = 'Night shift' and exists (select 1 from notifications where title like '%asks to join')); select id as rid from join_queue(:'cid') \gset
select t.as_user(:mgr); select t.denied('not anyone may answer', format('select decide_join(%L, true)', :'rid')); select t.as_user(:own); select decide_join(:'rid', false); select t.denied('answered once', format('select decide_join(%L, true)', :'rid'));
select t.as_user(:out); select t.check('may ask again', ask_to_join(:'code', '') = 'sent'); select t.as_user(:own); select set_join_code(:'cid', false); select t.as_user(:out); select t.check('a withdrawn code is dead', ask_to_join(:'code', '') = 'unknown');
do $$ begin for i in 1..8 loop perform ask_to_join('WRONGWRONG' || i, ''); end loop; end $$; select t.check('guessing stops after ten', ask_to_join('WRONGAGAIN22', '') = 'wait');
-- Full access is given only by someone who has it
select t.as_user(:adm); select t.denied('an inviter can''t invite an owner', format('insert into invitations(company_id, email, role_id, invited_by) values (%L, ''x@t.test'', %L, %L)', :'cid', :'ro', :adm)); select t.denied('nor make someone one', format('insert into membership_roles(membership_id, role_id, company_id) values (''eeee4040-3333-0000-0000-000000000005'', %L, %L)', :'ro', :'cid'));
insert into invitations(company_id, email, role_id, invited_by) values (:'cid', 'y@t.test', :'re', :adm); select t.check('but invites staff', (select count(*) from invitations where email = 'y@t.test') = 1);
select t.as_user(:own); insert into invitations(company_id, email, role_id, invited_by) values (:'cid', 'z@t.test', :'ro', :own); select t.check('the owner can', (select count(*) from invitations where email = 'z@t.test') = 1);
-- Skills
select t.as_user(:own); insert into staff_skills(id, company_id, user_id, skill, level, checked_by, checked_on, expires_on) values ('eeee4040-7777-0000-0000-000000000001', :'cid', :emp, 'Forklift', 'able', :own, app.today(:'cid'), app.today(:'cid') + 10);
select t.denied('not your own', format('insert into staff_skills(company_id, user_id, skill, checked_by, checked_on) values (%L, %L, ''Fire'', %L, current_date)', :'cid', :own, :own));
select t.as_user(:emp); select t.check('you see yours', (select count(*) from staff_skills) = 1); select t.denied('but can''t add to it', format('insert into staff_skills(company_id, user_id, skill, checked_by, checked_on) values (%L, %L, ''Barista'', %L, current_date)', :'cid', :emp, :emp));
update staff_skills set level = 'teaches'; select t.check('nor raise it', (select level from staff_skills) = 'able'); select t.as_user(:out); select t.check('strangers see none', (select count(*) from staff_skills) = 0);
select t.as_user(null); select app.remind_skills(); select app.remind_skills(); select t.check('both are reminded, once', (select count(*) from notifications where title = 'A skill needs checking again: Forklift') = 2);
-- Starter forms and saved views
select t.as_user(:own); select t.denied('the operator''s library is server-only', 'select count(*) from starter_forms');
insert into saved_views(company_id, user_id, page, name, query) values (:'cid', :own, '/', 'Coast', 'at=x'); select t.check('a view of the command centre', (select count(*) from saved_views where page = '/') = 1);
select t.as_user(null); delete from saved_views where company_id = :'cid';
