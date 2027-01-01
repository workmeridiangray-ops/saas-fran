-- Repeating tasks and announcements: the right day, once, and only for the right people.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee3131-0000-0000-0000-000000000001'''
\set emp '''eeee3131-0000-0000-0000-000000000002'''
\set oth '''eeee3131-0000-0000-0000-000000000003'''
\set ext '''eeee3131-0000-0000-0000-000000000004'''
select t.as_user(:own); select create_company('Repeat Co', 'repeat-co') as cid \gset
insert into branches(id, company_id, name, code, status, timezone) values ('eeee3131-2222-0000-0000-000000000001', :'cid', 'Auckland', 'AK', 'active', 'Pacific/Auckland'), ('eeee3131-2222-0000-0000-000000000002', :'cid', 'Lima', 'LM', 'active', 'America/Lima');
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
select t.as_user(null);
insert into memberships(id, company_id, user_id, status, branch_ids, external_kind) values ('eeee3131-3333-0000-0000-000000000002', :'cid', :emp, 'active', '{eeee3131-2222-0000-0000-000000000001}', null), ('eeee3131-3333-0000-0000-000000000003', :'cid', :oth, 'active', '{eeee3131-2222-0000-0000-000000000002}', null);
insert into membership_roles(membership_id, role_id, company_id) values ('eeee3131-3333-0000-0000-000000000002', :'re', :'cid'), ('eeee3131-3333-0000-0000-000000000003', :'re', :'cid');
-- Dates
select t.check('daily', app.next_repeat('day', '2026-01-01', '2026-02-28') = '2026-03-01');
select t.check('weekdays skip the weekend', app.next_repeat('weekday', '2026-01-01', '2026-01-02') = '2026-01-05' and app.next_repeat('weekday', '2026-01-01', '2026-01-03') = '2026-01-05' and app.next_repeat('weekday', '2026-01-01', '2026-01-05') = '2026-01-06');
select t.check('weekly keeps its weekday, from any day', bool_and(app.next_repeat('week', '2026-01-07', d::date) = (select min(x)::date from generate_series(date '2026-01-07', '2026-04-01', '7 days') x where x > d))) from generate_series(date '2026-01-07', '2026-03-01', '1 day') d;
select t.check('monthly on the 31st uses the last day of short months, then goes back', (select array_agg(x) from (with recursive r(x, n) as (select date '2026-01-31', 1 union all select app.next_repeat('month', '2026-01-31', x), n + 1 from r where n < 5) select x from r) q) = '{2026-01-31,2026-02-28,2026-03-31,2026-04-30,2026-05-31}');
select t.check('monthly from any day', bool_and(app.next_repeat('month', '2026-01-31', d::date) = (select min((date '2026-01-31' + make_interval(months => n))::date) from generate_series(0, 40) n where (date '2026-01-31' + make_interval(months => n))::date > d))) from generate_series(date '2026-01-30', '2028-03-05', '1 day') d;
select t.check('the first day counts', app.next_repeat(e, '2026-03-31', '2026-03-30') = '2026-03-31') from unnest('{day,weekday,week,month}'::text[]) e;
-- Writing the tasks
select t.as_user(:own);
insert into task_schedules(id, company_id, branch_id, title, assignee_id, created_by, every, due_time, start_on, next_on) values
  ('eeee3131-4444-0000-0000-000000000001', :'cid', 'eeee3131-2222-0000-0000-000000000001', 'Deep clean', :emp, :own, 'day', '18:00', '2026-06-10', '2026-06-10'),
  ('eeee3131-4444-0000-0000-000000000002', :'cid', 'eeee3131-2222-0000-0000-000000000002', 'Check doors', null, :own, 'week', '09:00', '2026-06-10', '2026-06-10');
select t.denied('people can''t run the scheduler', 'select app.run_task_schedules()');
select t.as_user(null);
select app.run_task_schedules('2026-06-09 11:59+00'); select t.check('not before midnight where the branch is', (select count(*) from tasks where company_id = :'cid') = 0);
select app.run_task_schedules('2026-06-09 12:00+00'); select app.run_task_schedules('2026-06-09 12:01+00');
select t.check('at midnight in Auckland one task appears, due at 18:00 there, and Lima waits', (select count(*) = 1 and min(title) = 'Deep clean' and min(due_at) = '2026-06-10 18:00 Pacific/Auckland' from tasks where company_id = :'cid'));
select t.check('the person is told', (select count(*) from notifications where user_id = :emp and title = 'New task: Deep clean') = 1);
select app.run_task_schedules('2026-06-10 05:00+00'); select t.check('Lima''s appears when its day starts', (select count(*) from tasks where company_id = :'cid' and title = 'Check doors') = 1);
select app.run_task_schedules('2026-06-20 05:00+00'); select t.check('after an outage only the latest day is written', (select count(*) = 2 and max(schedule_day) = '2026-06-20' from tasks where title = 'Deep clean' and company_id = :'cid') and (select max(schedule_day) from tasks where title = 'Check doors' and company_id = :'cid') = '2026-06-17');
update memberships set status = 'suspended' where company_id = :'cid' and user_id = :emp; select app.run_task_schedules('2026-06-21 05:00+00');
select t.check('when the person has left, the task is unassigned and its author is told', (select assignee_id is null from tasks where title = 'Deep clean' and schedule_day = '2026-06-21' and company_id = :'cid') and (select count(*) from notifications where user_id = :own and title = 'New task: Deep clean') = 1);
update memberships set status = 'active' where company_id = :'cid' and user_id = :emp;
update branches set status = 'closed', closed_at = now() where id = 'eeee3131-2222-0000-0000-000000000002'; select app.run_task_schedules('2026-07-21 05:00+00'); select t.check('a closed branch stops its schedule', (select not active from task_schedules where id = 'eeee3131-4444-0000-0000-000000000002'));
update branches set status = 'active', closed_at = null where id = 'eeee3131-2222-0000-0000-000000000002';
-- Announcements
select t.as_user(:emp);
select t.denied('staff can''t announce', format($$select announce(%L, 'Hello all', '', '{}', app.today(%L))$$, :'cid', :'cid'));
select t.as_user(:own);
select t.denied('not for a day gone by', format($$select announce(%L, 'Hello all', '', '{}', app.today(%L) - 1)$$, :'cid', :'cid')); select t.denied('not to unknown branches', format($$select announce(%L, 'Hello all', '', array[gen_random_uuid()], app.today(%L))$$, :'cid', :'cid'));
select t.denied('nor written directly', format($$insert into announcements(company_id, title, show_until, created_by) values (%L, 'Sneaky', current_date, auth.uid())$$, :'cid'));
select announce(:'cid', 'Everyone', 'Hi', '{}', app.today(:'cid')) as a1 \gset
select announce(:'cid', 'Lima only', 'Hi', '{eeee3131-2222-0000-0000-000000000002}', app.today(:'cid')) as a2 \gset
select t.check('the sender sees both', (select count(*) from announcements) = 2);
select t.as_user(:emp); select t.check('someone in Auckland sees only the one for everyone', (select string_agg(title, ',') from announcements) = 'Everyone' and (select count(*) from notifications where href = '/announcements') = 1);
select t.denied('staff can''t withdraw', format('select withdraw_announcement(%L)', :'a1'));
select t.as_user(:oth); select t.check('someone in Lima sees both', (select count(*) from announcements) = 2 and (select count(*) from notifications where href = '/announcements') = 2);
select t.as_user(:own); select withdraw_announcement(:'a1'); select t.check('withdrawing is recorded', (select withdrawn_at is not null from announcements where id = :'a1'));
select t.as_user(null); update memberships set external_kind = 'auditor' where company_id = :'cid' and user_id = :oth;
select t.as_user(:oth); select t.check('outside people see none', (select count(*) from announcements) = 0);
select t.as_user(:ext); select t.check('another company sees nothing', (select count(*) from announcements) = 0 and (select count(*) from task_schedules) = 0);
select t.as_user(null);
update tasks set status = 'cancelled' where company_id = :'cid';   -- later tests count overdue work
\echo repeating task and announcement tests passed
