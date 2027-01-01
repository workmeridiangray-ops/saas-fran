-- Equipment maintenance, learning paths, sessions and staff records: what happens by itself, and who may see what.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee3535-0000-0000-0000-000000000001'''
\set mgr '''eeee3535-0000-0000-0000-000000000002'''
\set emp '''eeee3535-0000-0000-0000-000000000003'''
\set far '''eeee3535-0000-0000-0000-000000000004'''
\set out '''eeee3535-0000-0000-0000-000000000005'''
\set b1 '''eeee3535-2222-0000-0000-000000000001'''
\set b2 '''eeee3535-2222-0000-0000-000000000002'''
\set oven '''eeee3535-4444-0000-0000-000000000001'''
\set plan '''eeee3535-4444-0000-0000-000000000002'''
select t.as_user(:own); select create_company('Upkeep Co', 'upkeep-co') as cid \gset
insert into branches(id, company_id, name, code, status) values (:b1, :'cid', 'Pier', 'P1', 'active'), (:b2, :'cid', 'Hill', 'H1', 'active');
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
select t.as_user(null);
insert into profiles(id, display_name, email) values (:own, 'Oz', 'oz35@example.com'), (:mgr, 'Mo', 'mo35@example.com'), (:emp, 'Em', 'em35@example.com'), (:far, 'Fay', 'fay35@example.com') on conflict (id) do update set display_name = excluded.display_name, email = excluded.email;
insert into memberships(id, company_id, user_id, status, branch_ids) values ('eeee3535-3333-0000-0000-000000000002', :'cid', :mgr, 'active', array[:b1]::uuid[]), ('eeee3535-3333-0000-0000-000000000003', :'cid', :emp, 'active', array[:b1]::uuid[]), ('eeee3535-3333-0000-0000-000000000004', :'cid', :far, 'active', array[:b2]::uuid[]);
insert into membership_roles(membership_id, role_id, company_id) values ('eeee3535-3333-0000-0000-000000000002', :'rm', :'cid'), ('eeee3535-3333-0000-0000-000000000003', :'re', :'cid'), ('eeee3535-3333-0000-0000-000000000004', :'rm', :'cid');

-- Equipment
select t.as_user(:own); insert into assets(id, company_id, branch_id, name) values (:oven, :'cid', :b1, 'Oven');
select t.as_user(:mgr);
insert into asset_plans(id, company_id, asset_id, title, every_days, next_due) values (:plan, :'cid', :oven, 'Clean the burners', 90, app.today(:'cid') + 3);
update assets set status = 'under_repair' where id = :oven; select t.check('time out of use starts by itself', (select count(*) from asset_downtime where to_at is null) = 1);
update assets set status = 'active' where id = :oven; select t.check('and ends by itself', (select count(*) from asset_downtime where to_at is null) = 0 and (select count(*) from asset_downtime) = 1);
select t.denied('nobody writes downtime by hand', format('insert into asset_downtime(company_id, asset_id) values (%L, %L)', :'cid', :oven));
select t.denied('the person looking after it has to work there', format($$insert into asset_jobs(company_id, asset_id, title, assignee_id) values (%L, %L, 'Fix door', %L)$$, :'cid', :oven, :far));
select t.as_user(:far); select t.check('another branch sees none of it', (select count(*) from assets) + (select count(*) from asset_plans) + (select count(*) from asset_downtime) = 0);
select t.denied('nor opens jobs on it', format($$insert into asset_jobs(company_id, asset_id, title) values (%L, %L, 'Fix door')$$, :'cid', :oven));
select t.as_user(null); select app.run_maintenance() as made \gset
select t.check('a job opens a week ahead, once', :made >= 1 and app.run_maintenance() = 0 and (select count(*) from asset_jobs where plan_id = :plan) = 1);
select t.check('the branch''s manager is told, the other one isn''t', (select count(*) from notifications where title = 'Service due: Oven' and user_id = :mgr) = 1 and (select count(*) from notifications where title = 'Service due: Oven' and user_id = :far) = 0);
select t.as_user(:mgr); select t.denied('a job isn''t finished without saying what was done', $$update asset_jobs set status = 'done'$$);
update asset_jobs set status = 'done', outcome = 'Cleaned', cost_minor = 4000; select t.check('the next service counts from today', (select next_due = app.today(:'cid') + 90 and last_done = app.today(:'cid') from asset_plans where id = :plan));
select t.denied('a finished job stays as it is', $$update asset_jobs set cost_minor = 1$$);
insert into asset_jobs(company_id, asset_id, title) values (:'cid', :oven, 'Door squeaks');
select t.as_user(:own); update assets set status = 'disposed' where id = :oven; select t.check('disposing closes its jobs and schedules', (select count(*) from asset_jobs where status = 'open') = 0 and not (select active from asset_plans where id = :plan));
select t.denied('and no new ones', format($$insert into asset_jobs(company_id, asset_id, title) values (%L, %L, 'Fix door')$$, :'cid', :oven));

-- Learning paths
insert into courses(id, company_id, title) values ('eeee3535-5555-0000-0000-000000000001', :'cid', 'One'), ('eeee3535-5555-0000-0000-000000000002', :'cid', 'Two'), ('eeee3535-5555-0000-0000-000000000003', :'cid', 'Three');
insert into learning_paths(id, company_id, title) values ('eeee3535-6666-0000-0000-000000000001', :'cid', 'New starters');
insert into path_courses(path_id, course_id, company_id, position) values ('eeee3535-6666-0000-0000-000000000001', 'eeee3535-5555-0000-0000-000000000001', :'cid', 1), ('eeee3535-6666-0000-0000-000000000001', 'eeee3535-5555-0000-0000-000000000002', :'cid', 2), ('eeee3535-6666-0000-0000-000000000001', 'eeee3535-5555-0000-0000-000000000003', :'cid', 3);
insert into enrolments(company_id, course_id, user_id, status, completed_at) values (:'cid', 'eeee3535-5555-0000-0000-000000000002', :emp, 'passed', now());
select assign_path('eeee3535-6666-0000-0000-000000000001', array[:emp]::uuid[]);
select t.check('the path starts with its first course only', (select count(*) from enrolments where user_id = :emp and status = 'assigned') = 1);
select t.as_user(:emp); update enrolments set status = 'passed', completed_at = now() where course_id = 'eeee3535-5555-0000-0000-000000000001';
select t.check('passing gives the next one not yet passed', (select string_agg(c.title, ',') from enrolments e join courses c on c.id = e.course_id where e.status = 'assigned') = 'Three');
update enrolments set status = 'passed', completed_at = now() where course_id = 'eeee3535-5555-0000-0000-000000000003';
select t.check('and the last one finishes the path', (select finished_at is not null from path_people) and (select count(*) from notifications where title = 'Learning path finished: New starters') = 1);
select t.denied('staff don''t assign paths', format($$select assign_path('eeee3535-6666-0000-0000-000000000001', array[%L]::uuid[])$$, :emp));
select t.as_user(:out); select t.denied('nor does another company', format($$select assign_path('eeee3535-6666-0000-0000-000000000001', array[%L]::uuid[])$$, :emp));

-- Sessions
select t.as_user(:own);
select t.denied('only people in the company are invited', format($$select plan_session(%L, null, null, 'Fire drill', now(), 30, '', '', false, array[%L]::uuid[])$$, :'cid', :out));
select plan_session(:'cid', 'eeee3535-5555-0000-0000-000000000001', :b1, 'Fire drill', now() - interval '1 hour', 30, 'Yard', 'Ana', true, array[:emp, :mgr]::uuid[]) as s1 \gset
select plan_session(:'cid', null, :b1, 'Next year', now() + interval '1 day', 30, '', '', false, array[:emp]::uuid[]) as s2 \gset
select t.denied('attendance waits for the start', format($$select mark_attendance(%L, array[%L]::uuid[])$$, :'s2', :emp));
select t.as_user(:emp); select t.check('an invited person sees the session and only their own line', (select count(*) from training_sessions) = 2 and (select count(*) from session_people) = 2);
select t.denied('but doesn''t mark themselves present', format($$select mark_attendance(%L, array[%L]::uuid[])$$, :'s1', :emp));
select t.as_user(:own); select mark_attendance(:'s1', array[:mgr]::uuid[]);
select t.check('attending completes the course; staying away doesn''t', (select count(*) from enrolments where course_id = 'eeee3535-5555-0000-0000-000000000001' and user_id = :mgr and status = 'passed') = 1 and (select status from session_people where session_id = :'s1' and user_id = :emp) = 'absent');
select t.denied('someone who completed it can''t be marked absent later', format($$select mark_attendance(%L, array[%L]::uuid[])$$, :'s1', :emp));
select cancel_session(:'s2'); select t.as_user(:emp); select t.check('cancelling tells everyone', (select count(*) from notifications where title = 'Training session cancelled: Next year') = 1);
select t.as_user(:far); select t.check('another branch doesn''t see the session', (select count(*) from training_sessions) = 0);

-- Staff records
select t.as_user(:emp);
update staff_contacts set phone = '555 0101', emergency_name = 'Sam' where user_id = :emp; update staff_private set address = '1 Main St' where user_id = :emp;
select t.check('people see and keep up their own record only', (select count(*) from staff_directory(:'cid')) = 1 and (select count(*) from staff_contacts) = 1 and (select address from staff_private) = '1 Main St');
update staff_profiles set job_title = 'Boss'; select t.check('but not their job title', (select job_title from staff_profiles) = '');
select t.as_user(:mgr); select t.check('a manager sees their team, and who to call', (select count(*) from staff_directory(:'cid')) = 2 and (select emergency_name from staff_contacts where user_id = :emp) = 'Sam');
select t.check('but not a home address', (select count(*) from staff_private where user_id = :emp) = 0);
update staff_profiles set job_title = 'Barista', started_on = '2026-01-05' where user_id = :emp; select t.check('and sets their job', (select job_title from staff_profiles where user_id = :emp) = 'Barista');
select start_staff_list(:'cid', :emp, 'joining') as steps \gset
select t.check('the joining list is copied onto the person', :steps = 6 and (select count(*) from staff_steps where user_id = :emp) = 6);
select t.denied('not twice', format($$select start_staff_list(%L, %L, 'joining')$$, :'cid', :emp)); select t.denied('not for yourself', format($$select start_staff_list(%L, %L, 'joining')$$, :'cid', :mgr)); select t.denied('not in another branch', format($$select start_staff_list(%L, %L, 'joining')$$, :'cid', :far));
select id as step1 from staff_steps where user_id = :emp and position = 1 \gset
select tick_staff_step(:'step1', true); select t.check('ticking records who and when', (select done_by = :mgr and done_at is not null from staff_steps where id = :'step1'));
select t.as_user(:emp); select t.check('the new person follows along', (select count(*) from staff_steps) = 6); select t.denied('but doesn''t tick their own', format('select tick_staff_step(%L, true)', :'step1'));
select t.as_user(:far); select t.check('another branch''s manager sees nobody here', (select count(*) from staff_directory(:'cid')) = 1 and (select count(*) from staff_steps) + (select count(*) from staff_contacts where user_id <> :far) = 0);
select t.as_user(:out); select t.check('another company sees nothing', (select count(*) from staff_directory(:'cid')) + (select count(*) from staff_profiles) + (select count(*) from staff_lists) + (select count(*) from learning_paths) + (select count(*) from path_people) = 0);
select t.as_user(:own); select t.check('the owner sees private details', (select address from staff_private where user_id = :emp) = '1 Main St');
select t.as_user(null); select 'maintenance, paths and staff tests passed' as result;
