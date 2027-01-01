-- Company settings, modules, numbering, daily sales, account codes, credits on platform invoices, server-only tables.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee3939-0000-0000-0000-000000000001'''
\set fin '''eeee3939-0000-0000-0000-000000000002'''
\set emp '''eeee3939-0000-0000-0000-000000000003'''
\set out '''eeee3939-0000-0000-0000-000000000004'''
\set mgr '''eeee3939-0000-0000-0000-000000000005'''
\set b1 '''eeee3939-2222-0000-0000-000000000001'''
\set b2 '''eeee3939-2222-0000-0000-000000000002'''
select t.as_user(null);
insert into profiles(id, email) select v, v || '@t.test' from unnest(array[:own, :fin, :emp, :out, :mgr]::uuid[]) v on conflict do nothing;
select t.as_user(:own); select create_company('Setup Co', 'setup-co-39') as cid \gset
insert into branches(id, company_id, name, code, status) values (:b1, :'cid', 'Pier', 'P1', 'active'), (:b2, :'cid', 'Hill', 'H1', 'active');
select id as rf from roles where company_id = :'cid' and name = 'Finance' \gset
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
select t.as_user(null);
insert into memberships(id, company_id, user_id, status) values ('eeee3939-3333-0000-0000-000000000002', :'cid', :fin, 'active'), ('eeee3939-3333-0000-0000-000000000003', :'cid', :emp, 'active'), ('eeee3939-3333-0000-0000-000000000005', :'cid', :mgr, 'active');
insert into membership_roles(membership_id, role_id, company_id) values ('eeee3939-3333-0000-0000-000000000002', :'rf', :'cid'), ('eeee3939-3333-0000-0000-000000000003', :'re', :'cid'), ('eeee3939-3333-0000-0000-000000000005', :'rm', :'cid');
update memberships set branch_ids = array[:b1]::uuid[] where id = 'eeee3939-3333-0000-0000-000000000005';
-- Company row
select t.as_user(:own); update companies set fiscal_year_start_month = 4, till_tolerance_minor = 200 where id = :'cid';
select t.check('the owner changes the financial year', (select fiscal_year_start_month from companies where id = :'cid') = 4);
select t.denied('nobody changes their own status', format('update companies set status = ''active'' where id = %L', :'cid')); select t.denied('nor the sample flag', format('update companies set is_sample_data = true where id = %L', :'cid'));
select t.denied('nor modules, except through the function', format('update companies set modules_off = ''{tasks}'' where id = %L', :'cid')); select t.denied('a made-up time zone', format('update companies set timezone = ''Mars/Base'' where id = %L', :'cid'));
select t.check('set-up changes are logged under the company', exists (select 1 from audit_log where company_id = :'cid' and table_name = 'companies' and op = 'UPDATE'));
-- Modules
select set_modules(:'cid', '{stock,tasks}'); select t.check('switched off', (select modules_off from companies where id = :'cid') = '{stock,tasks}');
select t.denied('people stays', format('select set_modules(%L, ''{people}'')', :'cid')); select t.denied('no invented module', format('select set_modules(%L, ''{magic}'')', :'cid')); select t.denied('people can''t ask the server function', format('select app.company_modules(%L)', :'cid'));
select t.as_user(:emp); select t.denied('staff can''t switch modules', format('select set_modules(%L, ''{}'')', :'cid'));
select t.as_user(null); select t.check('the server sees them gone', not ('tasks' = any (app.company_modules(:'cid')))); select t.as_user(:own); select set_modules(:'cid', '{}');
-- Numbering
select set_numbering(:'cid', 'ticket', 'HELP', 5, 9999); select t.check('own format', app.next_number(:'cid', 'ticket', 'TCK') = 'HELP-09999'); select app.next_number(:'cid', 'ticket', 'TCK');
select set_numbering(:'cid', 'ticket', 'HELP', 4, null); select t.check('numbers past the width keep every digit', app.next_number(:'cid', 'ticket', 'TCK') = 'HELP-10001');
select t.denied('never backwards', format('select set_numbering(%L, ''ticket'', ''HELP'', 4, 5)', :'cid')); select t.as_user(:emp); select t.denied('staff can''t', format('select set_numbering(%L, ''ticket'', ''X'', 4, null)', :'cid'));
-- Daily sales: a branch-limited manager sends, the owner checks
select t.as_user(:mgr); create temp table d(id uuid); grant all on d to public;
select t.denied('a gap needs a reason', format('select submit_day(%L, app.today(%L) - 1, 10000, 0, 4000, 5000, 0, 0, '''')', :b1, :'cid'));
insert into d select submit_day(:b1, app.today(:'cid') - 1, 10000, 0, 4000, 5900, 0, 0, ''); select t.check('within the allowed difference', (select difference_minor from daily_sales) = -100);
select t.denied('not for another branch', format('select submit_day(%L, app.today(%L) - 1, 1, 0, 1, 0, 0, 0, '''')', :b2, :'cid')); select t.denied('not for tomorrow', format('select submit_day(%L, app.today(%L) + 2, 1, 0, 1, 0, 0, 0, '''')', :b1, :'cid'));
select t.denied('nor check their own', 'select check_day((select id from d), true, '''')'); select t.denied('nor write the table directly', 'update daily_sales set status = ''checked''');
select t.as_user(:emp); select t.check('staff without sales see none', (select count(*) from daily_sales) = 0); select t.denied('nor check', 'select check_day((select id from d), true, '''')');
select t.as_user(:own); select t.denied('sending back needs words', 'select check_day((select id from d), false, '''')'); select check_day((select id from d), false, 'Count again');
select t.as_user(:mgr); select t.check('the sender is told', (select count(*) from notifications where title = 'Daily sales sent back') = 1); select submit_day(:b1, app.today(:'cid') - 1, 10000, 0, 4000, 6000, 0, 0, '');
select t.as_user(:own); select check_day((select id from d), true, ''); select t.as_user(:mgr); select t.denied('a checked day is fixed', format('select submit_day(%L, app.today(%L) - 1, 1, 0, 1, 0, 0, 0, '''')', :b1, :'cid'));
-- Adding up a month
select t.denied('not the month we are in', format('select report_month(%L, date_trunc(''month'', app.today(%L))::date)', :b1, :'cid')); select t.denied('nothing to add up', format('select report_month(%L, ''2026-02-01'')', :b1));
select submit_day(:b1, '2026-03-01', 50000, 1000, 49000, 0, 0, 0, ''), submit_day(:b1, '2026-03-02', 30000, 0, 30000, 0, 0, 0, ''); select report_month(:b1, '2026-03-01');
select t.check('gross and refunds add up', (select gross_minor = 80000 and exclusions_minor = 1000 from sales_reports where branch_id = :b1 and period = '2026-03-01')); select t.denied('once', format('select report_month(%L, ''2026-03-01'')', :b1));
select t.as_user(:own); select close_month(:'cid', '2026-03-01'); select t.denied('a closed month takes no days', format('select submit_day(%L, ''2026-03-03'', 1, 0, 1, 0, 0, 0, '''')', :b1));
-- Account codes
insert into account_codes(company_id, key, code) values (:'cid', 'bank', '1000'); select t.as_user(:emp); select t.denied('staff can''t set codes', format('insert into account_codes(company_id, key, code) values (%L, ''sales'', ''9'')', :'cid'));
-- Credits on the platform's invoices
select t.as_user(null);
insert into platform_invoices(id, company_id, subscription_id, plan_id, plan_version, number, period_start, period_end, amount_minor, currency, status, due_at, lines) select 'eeee3939-9999-0000-0000-000000000001', :'cid', s.id, s.plan_id, 1, 'INV-T39', now() - interval '1 month', now(), 29900, 'USD', 'open', now(), '[]' from subscriptions s where s.company_id = :'cid';
select t.denied('an unpaid invoice has nothing to give back', $$select app.start_credit('eeee3939-9999-0000-0000-000000000001', 100, 'Sorry', 'other', 'BT-1', null)$$);
update platform_invoices set status = 'paid', paid_at = now() where id = 'eeee3939-9999-0000-0000-000000000001';
select t.denied('not by card when no card paid', $$select app.start_credit('eeee3939-9999-0000-0000-000000000001', 100, 'Sorry', 'card', null, null)$$);
select app.start_credit('eeee3939-9999-0000-0000-000000000001', 20000, 'Outage', 'other', 'BT-1', null); select t.denied('never more than was paid', $$select app.start_credit('eeee3939-9999-0000-0000-000000000001', 9901, 'Outage', 'other', 'BT-2', null)$$);
select t.as_user(:own); select t.check('the customer sees it', (select amount_minor from platform_credits) = 20000); select t.denied('but can''t write one', $$select app.start_credit('eeee3939-9999-0000-0000-000000000001', 1, 'Mine', 'other', 'x', null)$$); select t.denied('or change one', 'update platform_credits set amount_minor = 1');
-- Another company, and tables only the server reads
select t.as_user(:out); select t.check('another company sees nothing', (select count(*) from daily_sales) + (select count(*) from platform_credits) + (select count(*) from account_codes) + (select count(*) from number_formats) = 0);
select t.denied('job history is for the server', 'select * from job_runs'); select t.denied('so are page versions', 'select * from site_pages');
select t.as_user(null); select app.purge_company(:'cid'); select t.check('credits are kept with the retained invoice', (select jsonb_array_length(credits) from retained_invoices where number = 'INV-T39') = 1);
