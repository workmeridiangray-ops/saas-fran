-- Time clock and gross pay: who may do what, and that the arithmetic is right.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee1111-0000-0000-0000-000000000001'''
\set emp '''eeee1111-0000-0000-0000-000000000002'''
\set mgr '''eeee1111-0000-0000-0000-000000000003'''
\set acc '''eeee1111-0000-0000-0000-000000000004'''
select t.as_user(:own); select create_company('Pay Co', 'pay-co') as cid \gset
insert into branches(id, company_id, name, code, status, timezone) values ('eeee1111-2222-0000-0000-000000000001', :'cid', 'Pier', 'P1', 'active', 'America/New_York'), ('eeee1111-2222-0000-0000-000000000002', :'cid', 'Hill', 'H1', 'active', 'UTC');
insert into roles(id, company_id, name, grants) values ('eeee1111-4444-0000-0000-000000000001', :'cid', 'Accounts', '[{"resource":"people","actions":["view","sensitive","approve","pay"]}]');
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
select t.as_user(null);
insert into memberships(id, company_id, user_id, status, branch_ids) values ('eeee1111-3333-0000-0000-000000000002', :'cid', :emp, 'active', '{eeee1111-2222-0000-0000-000000000001}'), ('eeee1111-3333-0000-0000-000000000003', :'cid', :mgr, 'active', '{eeee1111-2222-0000-0000-000000000001}'), ('eeee1111-3333-0000-0000-000000000004', :'cid', :acc, 'active', '{}');
insert into membership_roles(membership_id, role_id, company_id) values ('eeee1111-3333-0000-0000-000000000002', :'re', :'cid'), ('eeee1111-3333-0000-0000-000000000003', :'rm', :'cid'), ('eeee1111-3333-0000-0000-000000000004', 'eeee1111-4444-0000-0000-000000000001', :'cid');
select t.as_user(:emp);
select t.denied('nobody clocks in at another branch', format($$select clock_in(%L, 'eeee1111-2222-0000-0000-000000000002')$$, :'cid'));
select clock_in(:'cid', 'eeee1111-2222-0000-0000-000000000001'); select t.denied('...or twice', format($$select clock_in(%L, 'eeee1111-2222-0000-0000-000000000001')$$, :'cid'));
select t.denied('time can''t be written directly', $$update time_entries set clock_in = clock_in - interval '3 hours'$$);
select t.denied('a break can''t be longer than the work', format($$select clock_out(%L, 60, '')$$, :'cid')); select clock_out(:'cid', 0, 'done'); select t.check('clocking out sends it for approval', (select status from time_entries) = 'pending');
select t.denied('nobody approves their own time', format($$select time_decide(%L, array(select id from time_entries), true, '')$$, :'cid'));
select t.as_user(:mgr); select time_decide(:'cid', array(select id from time_entries), false, 'Test entry'); select t.as_user(:emp); select t.check('a refusal reaches the person', (select count(*) from notifications where title like 'Your time on%') = 1);
-- Two full weeks in January 2026 (Monday the 5th): week one 45 h, week two 40 h. 23:00 in New York on the 9th is already the 10th in UTC.
select time_fix(:'cid', null, :emp, 'eeee1111-2222-0000-0000-000000000001', (d + time '09:00') at time zone 'America/New_York', (d + time '18:00') at time zone 'America/New_York', 0, 'Paper sheet') from (select date '2026-01-05' + i d from generate_series(0, 4) i) x;
select time_fix(:'cid', null, :emp, 'eeee1111-2222-0000-0000-000000000001', (d + time '09:00') at time zone 'America/New_York', (d + time '17:30') at time zone 'America/New_York', 30, 'Paper sheet') from (select date '2026-01-12' + i d from generate_series(0, 4) i) x;
select t.denied('time can''t overlap', format($$select time_fix(%L, null, %L, 'eeee1111-2222-0000-0000-000000000001', '2026-01-05 15:00Z', '2026-01-05 16:00Z', 0, 'again')$$, :'cid', :emp)); select t.denied('...or be in the future', format($$select time_fix(%L, null, %L, 'eeee1111-2222-0000-0000-000000000001', now(), now() + interval '3 hours', 0, 'early')$$, :'cid', :emp));
select t.denied('an employee can''t add time for someone else', format($$select time_fix(%L, null, %L, 'eeee1111-2222-0000-0000-000000000001', '2026-01-05 15:00Z', '2026-01-05 16:00Z', 0, 'favour')$$, :'cid', :mgr));
select t.denied('an employee can''t open pay', format($$select pay_run_create(%L, '2026-01-01', '2026-01-31')$$, :'cid')); select t.as_user(:mgr); select t.denied('nor can a branch manager', format($$select pay_rate_set(%L, %L, 'hourly', 9999, '2026-01-01')$$, :'cid', :emp)); select t.check('...or see rates', (select count(*) from pay_rates) = 0);
select t.as_user(:acc); select t.denied('nobody sets their own pay', format($$select pay_rate_set(%L, %L, 'monthly', 999999, '2026-01-01')$$, :'cid', :acc));
select pay_rate_set(:'cid', :emp, 'hourly', 2000, '2026-01-01'); select pay_rate_set(:'cid', :mgr, 'monthly', 310000, '2026-01-11');
insert into leave_requests(company_id, user_id, from_date, to_date, kind) select :'cid', :acc, '2026-03-01', '2026-03-02', 'annual';
select t.as_user(null); insert into leave_requests(company_id, user_id, from_date, to_date, kind, status) values (:'cid', :emp, '2026-01-16', '2026-01-19', 'annual', 'approved');
select t.as_user(:acc); select pay_settings_save(:'cid', 2400, 1.5, 480);
select pay_run_create(:'cid', '2026-01-01', '2026-01-31') as run \gset
select t.denied('a day is never in two runs', format($$select pay_run_create(%L, '2026-01-31', '2026-02-10')$$, :'cid'));
select t.denied('undecided time blocks approval', format($$select pay_run_approve(%L, 0)$$, :'run'));
select t.as_user(:mgr); select time_decide(:'cid', array(select id from time_entries where status = 'pending' and work_day <> '2026-01-16'), true, '');
select t.as_user(:own); select pay_run_recalc(:'run');
-- 80 h regular less the 8 h still undecided on the 16th = 72 h at 20.00; 5 h overtime at 30.00; leave on Friday 16 and Monday 19 (not the weekend) = 16 h.
select t.check('hours, overtime and leave are right', (select (regular_minutes, overtime_minutes, leave_minutes, hourly_minor, overtime_minor, leave_minor, gross_minor) = (72*60, 300, 960, 144000, 15000, 32000, 191000) from pay_lines where user_id = :emp));
select t.check('a salary counts from the day it starts', (select salary_minor from pay_lines where user_id = :mgr) = 210000);   -- 21 of 31 days
select t.as_user(:mgr); select time_decide(:'cid', array(select id from time_entries where status = 'pending'), false, 'On leave that day');
select t.as_user(:acc); select pay_adjust(:'run', :emp, 'Travel', 1250); select t.denied('the person who starts a run can''t approve it', format($$select pay_run_approve(%L, 402250)$$, :'run'));
select t.as_user(:emp); select t.check('drafts are hidden from staff', (select count(*) from pay_lines) = 0 and (select count(*) from pay_runs) = 0);
select t.as_user(:own); select t.denied('approval needs the total that was checked', format($$select pay_run_approve(%L, 401000)$$, :'run')); select pay_run_approve(:'run', 402250);
select t.as_user(:emp); select t.check('staff see their own approved pay and nobody else''s', (select count(*) from pay_lines) = 1 and (select gross_minor from pay_lines) = 192250 and (select count(*) from pay_rates) = 1);
select t.as_user(:mgr); select t.denied('paid time is fixed', format($$select time_fix(%L, %L, null, 'eeee1111-2222-0000-0000-000000000001', '2026-01-05 14:00Z', '2026-01-05 15:00Z', 0, 'oops')$$, :'cid', (select id from time_entries where work_day = '2026-01-05')));
-- Two hours turn up late for week one, which already passed 40 h: every minute is overtime, and lands in the next run.
select time_fix(:'cid', null, :emp, 'eeee1111-2222-0000-0000-000000000001', '2026-01-05 11:00Z', '2026-01-05 13:00Z', 0, 'Forgotten early start'); select t.as_user(:own); select time_decide(:'cid', array(select id from time_entries where status = 'pending'), true, '');
select pay_run_create(:'cid', '2026-02-01', '2026-02-28') as feb \gset
select t.check('late time is paid once, as the overtime it is', (select (regular_minutes, overtime_minutes, gross_minor) = (0, 120, 6000) from pay_lines where run_id = :'feb' and user_id = :emp));
select t.denied('a rate can''t change inside approved pay', format($$select pay_rate_set(%L, %L, 'hourly', 1, '2026-01-15')$$, :'cid', :emp));
select pay_run_cancel(:'run', 'Wrong period'); select t.check('cancelling frees the time', (select count(*) from time_entries where pay_run_id is not null) = 0);
-- Terminals
select t.denied('customers can''t call the terminal function', format($$select app.device_punch(%L, 'P1', '7', now(), 'in', 'x')$$, :'cid'));
select t.as_user(:own); select set_staff_number(:'cid', :emp, '1007'); select t.denied('staff numbers are unique', format($$select set_staff_number(%L, %L, '1007')$$, :'cid', :mgr)); select t.as_user(null);
select t.check('in', (select result from app.device_punch(:'cid', 'p1', '1007', now() - interval '3 hours', 'toggle', 'e1')) = 'in');
select t.check('a resend changes nothing', (select result from app.device_punch(:'cid', 'p1', '1007', now() - interval '3 hours', 'toggle', 'e1')) = 'in' and (select count(*) from clock_punches where external_id = 'e1') = 1);
select t.check('in again is a problem, not a second shift', (select result from app.device_punch(:'cid', 'P1', '1007', now() - interval '2 hours', 'in', 'e2')) = 'problem');
select t.check('out', (select result from app.device_punch(:'cid', 'P1', '1007', now() - interval '1 hour', 'toggle', 'e3')) = 'out'); select t.check('an unknown number is kept for the manager', (select result from app.device_punch(:'cid', 'P1', '9', now(), 'in', 'e4')) = 'problem');
select t.as_user(:mgr); select t.check('two hours came from the terminal', (select minutes from time_entries where source = 'device') = 120); select punch_resolve((select id from clock_punches where external_id = 'e4')); select t.check('and problems can be cleared', (select count(*) from clock_punches where result = 'problem' and not resolved) = 1);
select t.as_user(:emp); select clock_in(:'cid', 'eeee1111-2222-0000-0000-000000000001'); select clock_out(:'cid', 0, ''); select t.as_user(null);
select t.check('a terminal that was offline can report an earlier shift', (select result from app.device_punch(:'cid', 'P1', '1007', now() - interval '30 hours', 'toggle', 'l1')) = 'in' and (select result from app.device_punch(:'cid', 'P1', '1007', now() - interval '26 hours', 'toggle', 'l2')) = 'out');
select pg_sleep(1.1); select t.as_user(:emp); select clock_in(:'cid', 'eeee1111-2222-0000-0000-000000000001'); select t.denied('time can''t be added over a shift in progress', format($$select time_fix(%L, null, %L, 'eeee1111-2222-0000-0000-000000000001', now() - interval '10 minutes', now() + interval '30 seconds', 0, 'over the top')$$, :'cid', :emp));
-- "Today" is where the company is. These two zones are 26 hours apart, so at any moment at least one is on a different date from the server.
select t.as_user(null); create temp table zones as select z, (now() at time zone z)::date d from unnest(array['Etc/GMT+12','Pacific/Kiritimati']) z;
update companies set timezone = 'Etc/GMT+12' where id = :'cid'; select t.check('a company far behind has its own date', app.today(:'cid') = (select d from zones where z = 'Etc/GMT+12'));
update companies set timezone = 'Pacific/Kiritimati' where id = :'cid'; select t.check('so does one far ahead', app.today(:'cid') = (select d from zones where z = 'Pacific/Kiritimati'));
create function pg_temp.why(stmt text) returns text language plpgsql as $$ begin execute stmt; return ''; exception when others then return sqlerrm; end $$;
create function pg_temp.ends_today(c uuid, zone text) returns text language plpgsql as $$ declare r uuid; msg text; begin
  update companies set timezone = zone where id = c; perform t.as_user('eeee1111-0000-0000-0000-000000000004'); r := pay_run_create(c, app.today(c) - 3, app.today(c)); perform t.as_user('eeee1111-0000-0000-0000-000000000001');
  msg := pg_temp.why(format('select pay_run_approve(%L, 0)', r)); perform pay_run_cancel(r, 'Only a test'); perform t.as_user(null); return msg; end $$;
select t.check('pay can''t be approved on the last day of its period, wherever the company is', pg_temp.ends_today(:'cid', z) like '%hasn''t finished%') from zones;
select t.as_user(null); select 'payroll tests passed' as result;
