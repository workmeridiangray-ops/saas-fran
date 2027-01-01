-- Document audience, equipment moves, disputes, practical sign-off, availability, staffing and major incidents.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee3838-0000-0000-0000-000000000001'''
\set mgr '''eeee3838-0000-0000-0000-000000000002'''
\set emp '''eeee3838-0000-0000-0000-000000000003'''
select t.as_user(:own); select create_company('Aud Co', 'aud-co') as cid \gset
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
insert into branches(company_id, name, code, status) values (:'cid', 'North', 'F1', 'active') returning id as b1 \gset
insert into branches(company_id, name, code, status) values (:'cid', 'South', 'F2', 'active') returning id as b2 \gset
select t.as_user(null);
update subscriptions set plan_id = 'scale', plan_version = (select max(version) from plan_versions where plan_id = 'scale') where company_id = :'cid';
insert into profiles(id, display_name, email) values (:own, 'Oz', 'oz38@example.com'), (:mgr, 'Mo', 'mo38@example.com'), (:emp, 'Em', 'em38@example.com') on conflict (id) do nothing;
insert into memberships(id, company_id, user_id, status, branch_ids) values ('eeee3838-3333-0000-0000-000000000002', :'cid', :mgr, 'active', array[:'b1'::uuid]), ('eeee3838-3333-0000-0000-000000000003', :'cid', :emp, 'active', array[:'b1'::uuid]);
insert into membership_roles(membership_id, role_id, company_id) values ('eeee3838-3333-0000-0000-000000000002', :'rm', :'cid'), ('eeee3838-3333-0000-0000-000000000003', :'re', :'cid');

select t.as_user(:own);
insert into courses(company_id, title, practical) values (:'cid', 'Knife skills', 'Dice an onion safely') returning id as c \gset
insert into documents(company_id, title, created_by, branch_ids, status, current_version, course_id) values (:'cid', 'South only', :own, array[:'b2'::uuid], 'published', 1, :'c') returning id as d1 \gset
insert into documents(company_id, title, created_by, role_ids, status, current_version, course_id) values (:'cid', 'Managers only', :own, array[:'rm'::uuid], 'published', 1, :'c') returning id as d2 \gset
insert into documents(company_id, title, created_by, status, current_version) values (:'cid', 'Everyone', :own, 'published', 1) returning id as d3 \gset
select t.denied('an unknown branch', format('update documents set branch_ids = array[gen_random_uuid()] where id = %L', :'d1'));
select t.check('only managers are asked to read it', (select array_agg(name) from document_people(:'d2')) = array['Mo']); select t.check('the owner covers every branch', (select array_agg(name) from document_people(:'d1')) = array['Oz']);
select t.as_user(:mgr); select t.check('a manager sees what is for them', (select array_agg(title order by title) from documents) = array['Everyone', 'Managers only']); select t.denied('a manager publishing', format('select notify_document(%L, false)', :'d3'));
select t.as_user(:emp); select t.check('an employee sees less', (select array_agg(title) from documents) = array['Everyone']); select t.check('and can''t list who the others are for', not exists (select 1 from document_people(:'d2')));
select t.as_user(:own); select t.check('one person is told', notify_document(:'d2', true) = 1); select t.check('and given the course', exists (select 1 from enrolments where user_id = :mgr and course_id = :'c' and status = 'assigned'));

-- Practical sign-off
select t.as_user(:mgr); update enrolments set status = 'passed', score = 100, completed_at = now() where user_id = :mgr; select t.check('the quiz alone isn''t a pass', (select status = 'practical' and completed_at is null from enrolments where user_id = :mgr));
select id as e from enrolments where user_id = :mgr \gset
select t.denied('signing yourself off', format('select sign_practical(%L, true, %L)', :'e', '')); select t.denied('writing the signature', format('update enrolments set practical_by = %L, practical_at = now() where id = %L', :own, :'e'));
select t.as_user(:own); select t.denied('not yet, without saying why', format('select sign_practical(%L, false, %L)', :'e', '')); select sign_practical(:'e', false, 'Keep your fingers back'); select t.check('still waiting', (select status from enrolments where id = :'e') = 'practical');
select sign_practical(:'e', true, ''); select t.check('passed and signed', (select status = 'passed' and practical_by = :own and completed_at is not null from enrolments where id = :'e')); select t.denied('signing twice', format('select sign_practical(%L, true, %L)', :'e', ''));
update enrolments set status = 'assigned', attempts = 0 where id = :'e'; select t.check('reassigning clears the signature', (select practical_by is null from enrolments where id = :'e'));

-- Equipment
insert into assets(company_id, branch_id, name) values (:'cid', :'b1', 'Oven') returning id as a \gset
select t.as_user(:mgr); select t.denied('moving to a branch you don''t look after', format('select move_asset(%L, %L, %L)', :'a', :'b2', '')); select t.as_user(:own); select t.denied('moving nowhere', format('select move_asset(%L, %L, %L)', :'a', :'b1', '')); select move_asset(:'a', :'b2', 'Spare');
select t.check('it moved, with a record', (select branch_id from assets where id = :'a') = :'b2' and (select note from asset_moves where asset_id = :'a') = 'Spare'); select t.as_user(:mgr); select t.check('and left the old manager''s list', not exists (select 1 from assets where id = :'a') and not exists (select 1 from asset_moves));

-- Disputes
select t.as_user(:own); insert into inspection_templates(company_id, name, items) values (:'cid', 'T', '[{"id":"a","text":"A","weight":1}]') returning id as tp \gset
select t.as_user(null); insert into inspections(company_id, branch_id, template_id, inspector_id, scheduled_for, status, completed_at, score) values (:'cid', :'b1', :'tp', :emp, current_date, 'completed', now(), 40) returning id as i \gset
select t.as_user(:mgr); select t.denied('no reason', format('select dispute_inspection(%L, %L)', :'i', '')); select dispute_inspection(:'i', 'The fridge was being serviced'); select t.denied('twice', format('select dispute_inspection(%L, %L)', :'i', 'And again please'));
select id as dis from inspection_disputes \gset
select t.denied('deciding your own', format('select decide_dispute(%L, true, %L)', :'dis', 'Fair point')); select t.denied('writing the decision', format('update inspection_disputes set status = %L where id = %L', 'kept', :'dis'));
select t.as_user(:own); select t.check('the owner was told', exists (select 1 from notifications where user_id = :own and title = 'Inspection result disputed')); select decide_dispute(:'dis', true, 'Fair point') as again \gset
select t.check('set aside, and booked again', (select set_aside from inspections where id = :'i') and (select status = 'scheduled' and inspector_id = :emp from inspections where id = :'again'));

-- Availability and staffing
select t.as_user(:emp); insert into staff_availability(company_id, user_id, weekday, can_work) values (:'cid', :emp, 1, false); select t.denied('someone else''s availability', format('insert into staff_availability(company_id, user_id, weekday, can_work) values (%L, %L, 1, false)', :'cid', :mgr)); select t.denied('staffing', format('insert into branch_staffing values (%L, %L, 1, 2)', :'cid', :'b1'));
select t.as_user(:mgr); select t.check('a manager sees their team''s availability', (select count(*) from staff_availability) = 1); insert into branch_staffing values (:'cid', :'b1', 1, 2); select t.denied('another branch''s staffing', format('insert into branch_staffing values (%L, %L, 1, 2)', :'cid', :'b2'));

-- Major incidents
select t.as_user(:own); insert into tickets(company_id, branch_id, number, kind, title, created_by) values (:'cid', :'b2', 'T-1', 'incident', 'Tills are down', :own) returning id as k \gset
select t.denied('no branches', format('select declare_incident(%L, %L, %L, %L)', :'k', 'Cards fail', '{}', :own)); select declare_incident(:'k', 'Cards fail', array[:'b1', :'b2']::uuid[], :own); select t.denied('declaring twice', format('select declare_incident(%L, %L, array[%L]::uuid[], %L)', :'k', 'Cards fail', :'b1', :own));
select t.as_user(:mgr); select t.check('an affected manager follows it without the ticket', exists (select 1 from major_incidents) and not exists (select 1 from tickets where id = :'k') and exists (select 1 from notifications where user_id = :mgr and title = 'Major incident: Tills are down')); select t.denied('but can''t update it', format('select update_incident(%L, %L, %L, %L)', :'k', 'known', 'Found it', ''));
select t.as_user(:own); select update_incident(:'k', 'known', 'The provider is fixing it', ''); select t.denied('ending it without a review', format('select update_incident(%L, %L, %L, %L)', :'k', 'over', 'Working again', '')); select update_incident(:'k', 'over', 'Working again', 'Provider outage; keep a spare terminal');
select t.check('over, and the ticket resolved', (select ended_at is not null from major_incidents) and (select status from tickets where id = :'k') = 'resolved' and (select count(*) from incident_updates) = 3); select t.denied('updating it afterwards', format('select update_incident(%L, %L, %L, %L)', :'k', 'known', 'More', ''));
select 'audience and incident tests passed';
