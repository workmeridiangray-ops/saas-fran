-- Add-ons, discount codes, itemised invoices, and help requests with read-only access that the customer controls.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee3636-0000-0000-0000-000000000001'''
\set emp '''eeee3636-0000-0000-0000-000000000002'''
\set sup '''eeee3636-0000-0000-0000-000000000003'''
\set oth '''eeee3636-0000-0000-0000-000000000004'''
\set seats '''eeee3636-1111-0000-0000-000000000001'''
select t.as_user(:own); select create_company('Ops Co', 'ops-co') as cid \gset
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
insert into branches(company_id, name, code, status) values (:'cid', 'Main', 'O1', 'active');
select t.as_user(null);
insert into profiles(id, display_name, email) values (:own, 'Oz', 'oz36@example.com'), (:emp, 'Em', 'em36@example.com'), (:sup, 'Su', 'su36@example.com'), (:oth, 'Ot', 'ot36@example.com') on conflict (id) do update set display_name = excluded.display_name, email = excluded.email;
insert into memberships(id, company_id, user_id, status) values ('eeee3636-3333-0000-0000-000000000002', :'cid', :emp, 'active');
insert into membership_roles(membership_id, role_id, company_id) values ('eeee3636-3333-0000-0000-000000000002', :'re', :'cid');
insert into platform_staff(user_id, role) values (:sup, 'support') on conflict do nothing;
insert into addons(id, name, monthly_price_minor, extra_users) values (:seats, '10 more users', 2000, 10);
insert into coupons(code, percent, months, max_uses) values ('HALF-2', 50, 2, 1); insert into coupons(code, percent) values ('FREE-ALL', 100); insert into coupons(code, amount_minor, valid_until) values ('OLD-ONE', 100, current_date - 1);
select max_users as before, monthly_price_minor as price from app.current_plan(:'cid') \gset

-- Add-ons and discounts
select t.as_user(:emp); select t.denied('an employee can''t buy', format('select add_addon(%L, %L, 1)', :'cid', :seats)); select t.denied('or use a code', format($$select redeem_coupon(%L, 'HALF-2')$$, :'cid')); select t.denied('or see the next invoice', format('select next_invoice(%L)', :'cid'));
select t.denied('codes can''t be listed', 'select * from coupons');
select t.as_user(:own); select t.denied('no more than 50', format('select add_addon(%L, %L, 51)', :'cid', :seats));
select add_addon(:'cid', :seats, 2) as line \gset
select t.check('an add-on raises the limit at once', (select max_users from app.current_plan(:'cid')) = :before + 20);
select t.denied('a made-up code', format($$select redeem_coupon(%L, 'NOPE-1')$$, :'cid')); select t.denied('a code past its date', format($$select redeem_coupon(%L, 'OLD-ONE')$$, :'cid'));
select redeem_coupon(:'cid', 'half-2'); select t.denied('one discount at a time', format($$select redeem_coupon(%L, 'FREE-ALL')$$, :'cid'));
select t.denied('limits can''t be written directly', format('update company_addons set qty = 40 where company_id = %L and (select count(*) from company_addons where qty = 40) = 1/0', :'cid'));
select t.check('the preview adds up', (select sum((l->>'amount')::bigint) from jsonb_array_elements(next_invoice(:'cid')) l) = round((:price + 4000) / 2.0));
select t.as_user(null); update subscriptions set current_period_end = now() - interval '1 minute' where company_id = :'cid'; update company_addons set charged_from = (select current_period_end from subscriptions where company_id = :'cid') where company_id = :'cid'; select app.run_renewals();
select t.check('the invoice matches it and lists each line', (select amount_minor = round((:price + 4000) / 2.0) and jsonb_array_length(lines) = 3 from platform_invoices where company_id = :'cid'));
select t.check('one month of the discount is used', (select months_left from coupon_uses where company_id = :'cid') = 1);
select app.run_renewals(); select t.check('running again charges nothing more', (select count(*) from platform_invoices where company_id = :'cid') = 1 and (select months_left from coupon_uses where company_id = :'cid') = 1);
select app.mark_invoice_paid(id) from platform_invoices where company_id = :'cid';
-- Half-way through a paid month: half a month is charged once.
update subscriptions set period_start = now() - interval '15 days', current_period_end = now() + interval '15 days' where company_id = :'cid';
select t.as_user(:own); select add_addon(:'cid', :seats, 1) as line2 \gset
select t.check('adding mid-month charges the days left, then the full month', (select count(*) from jsonb_array_elements(next_invoice(:'cid')) l where (l->>'kind' = 'part' and (l->>'amount')::int = 1000) or (l->>'kind' = 'addon' and (l->>'amount')::int in (2000, 4000))) = 3);
select remove_addon(:'line2'); select t.check('removing keeps it to the end of the month, charged for that part only', (select max_users from app.current_plan(:'cid')) = :before + 30 and (select count(*) from jsonb_array_elements(next_invoice(:'cid')) l where l->>'kind' = 'part') = 1 and (select count(*) from jsonb_array_elements(next_invoice(:'cid')) l where l->>'kind' = 'addon') = 1);
select t.denied('it can''t be removed twice', format('select remove_addon(%L)', :'line2'));
-- A full discount pays itself.
select t.as_user(:oth); select create_company('Free Co', 'free-co') as fid \gset
select redeem_coupon(:'fid', 'FREE-ALL'); select t.as_user(null); update subscriptions set current_period_end = now() - interval '1 minute' where company_id = :'fid'; select app.run_renewals();
select t.check('a full discount leaves the company active, with nothing owed', (select status from companies where id = :'fid') = 'active' and (select status = 'paid' and amount_minor = 0 from platform_invoices where company_id = :'fid'));
-- Sample workspaces end, they aren't invoiced.
select t.as_user(:oth); select create_company('Demo Co', 'demo-co') as sid \gset
select t.as_user(null); update companies set is_sample_data = true where id = :'sid'; update subscriptions set current_period_end = now() - interval '1 minute' where company_id = :'sid'; select app.run_renewals();
select t.check('a sample workspace is closed, not invoiced', (select status from companies where id = :'sid') = 'closing' and (select count(*) from platform_invoices where company_id = :'sid') = 0);
update companies set closing_at = now() - interval '2 days' where id = :'sid'; select app.purge_closed_companies(90); select t.check('and removed a day later, others kept', (select count(*) from companies where id = :'sid') = 0 and (select count(*) from companies where id = :'cid') = 1);

-- Help requests
select t.as_user(:emp); select open_support_request(:'cid', 'problem', 'Printer page is blank', 'It shows nothing.') as rid \gset
select t.check('the person who asked sees it', (select count(*) from support_messages) = 1);
select t.as_user(:oth); select t.check('another company doesn''t', (select count(*) from support_requests) + (select count(*) from support_messages) = 0); select t.denied('nor answers it', format($$select reply_support_request(%L, 'hi there', false)$$, :'rid'));
select t.as_user(:own); select t.check('the owner sees it too', (select count(*) from support_requests where id = :'rid') = 1);
select t.denied('nobody can pose as staff', format($$insert into support_messages(company_id, request_id, author_id, from_staff, body) values (%L, %L, %L, true, 'Send your password')$$, :'cid', :'rid', :own));

-- Access
select t.as_user(:sup); select t.check('staff see nothing without permission', (select count(*) from branches) = 0 and (select count(*) from companies where id = :'cid') = 0);
select t.denied('and can''t give it to themselves', format($$insert into support_access_grants(company_id, staff_user_id, granted_by, reason, expires_at) values (%L, %L, %L, 'Let me in', now() + interval '1 day')$$, :'cid', :sup, :sup));
select t.as_user(null); insert into support_access_requests(company_id, staff_user_id, request_id, reason, hours) values (:'cid', :sup, :'rid', 'See the blank page', 4) returning id as aid \gset
select t.as_user(:sup); select t.denied('or approve their own request', format('select decide_support_access(%L, true)', :'aid'));
select t.as_user(:emp); select t.denied('an employee can''t let them in', format('select decide_support_access(%L, true)', :'aid'));
select t.as_user(:own); select decide_support_access(:'aid', true); select t.denied('a request is answered once', format('select decide_support_access(%L, true)', :'aid'));
select t.as_user(:sup); select t.check('once allowed, staff can read', (select count(*) from branches) = 1);
select t.denied('but not add', format($$insert into branches(company_id, name, code) values (%L, 'Sneaky', 'S1')$$, :'cid'));
update branches set name = 'Changed'; select t.check('or change anything', (select name from branches) = 'Main');
select t.check('private staff details stay hidden', (select count(*) from staff_private) + (select count(*) from staff_contacts) + (select count(*) from pay_rates) = 0);
select t.as_user(:own); select end_support_access(id) from support_access_grants where company_id = :'cid';
select t.as_user(:sup); select t.check('ending it works at once', (select count(*) from branches) = 0);
select t.as_user(null); insert into support_access_grants(company_id, staff_user_id, granted_by, reason, expires_at, created_at) values (:'cid', :sup, :own, 'Expired one', now() - interval '1 minute', now() - interval '1 hour');
select t.as_user(:sup); select t.check('and it stops by itself when the time is up', (select count(*) from branches) = 0);
select t.denied('demo requests are for the app alone', 'select * from demo_requests'); select t.denied('nobody writes them directly', $$insert into demo_requests(name, email, company) values ('x', 'x@example.com', 'x')$$);
select 'operator tool tests passed' as result;
