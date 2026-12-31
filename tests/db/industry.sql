-- Industry tools: the rules that must hold whatever the screen does.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''dddd1111-0000-0000-0000-000000000001'''
\set emp '''dddd1111-0000-0000-0000-000000000002'''
select t.as_user(:own); select create_company('Ind Co', 'ind-co') as cid \gset
insert into branches(id, company_id, name, code, status) values ('dddd1111-2222-0000-0000-000000000001', :'cid', 'Pier', 'P1', 'active'), ('dddd1111-2222-0000-0000-000000000002', :'cid', 'Hill', 'H1', 'active');
select id as re from roles where company_id = :'cid' and name = 'Employee' \gset
select t.as_user(null); insert into memberships(id, company_id, user_id, status, branch_ids) values ('dddd1111-3333-0000-0000-000000000002', :'cid', :emp, 'active', '{dddd1111-2222-0000-0000-000000000001}'); insert into membership_roles(membership_id, role_id, company_id) values ('dddd1111-3333-0000-0000-000000000002', :'re', :'cid');
select t.as_user(:own);
insert into temp_points(id, company_id, branch_id, name, min_c, max_c) values ('dddd1111-5555-0000-0000-000000000001', :'cid', 'dddd1111-2222-0000-0000-000000000001', 'Fridge', 1, 5), ('dddd1111-5555-0000-0000-000000000002', :'cid', 'dddd1111-2222-0000-0000-000000000002', 'Hill fridge', 1, 5);
select t.as_user(:emp);
select t.check('an employee sees check points of their branch only', (select count(*) from temp_points) = 1);
insert into temp_readings(company_id, branch_id, point_id, celsius, ok, taken_by, taken_at) values (:'cid', 'dddd1111-2222-0000-0000-000000000001', 'dddd1111-5555-0000-0000-000000000001', 4, false, :own, '2020-01-01');
select t.check('the database sets the verdict, person and time, not the sender', (select ok and taken_by = :emp and taken_at > now() - interval '1 minute' from temp_readings));
select t.denied('an unsafe reading needs a note', format($$insert into temp_readings(company_id, branch_id, point_id, celsius, ok, taken_by) values (%L, 'dddd1111-2222-0000-0000-000000000001', 'dddd1111-5555-0000-0000-000000000001', 9, true, %L)$$, :'cid', :emp));
insert into temp_readings(company_id, branch_id, point_id, celsius, ok, action_note, taken_by) values (:'cid', 'dddd1111-2222-0000-0000-000000000001', 'dddd1111-5555-0000-0000-000000000001', 9, true, 'Moved the stock', :emp);
select t.denied('readings can''t be edited', $$update temp_readings set celsius = 4$$); select t.denied('...or deleted', $$delete from temp_readings$$);
select t.as_user(:own); select t.check('an unsafe reading opens an urgent task', (select count(*) from tasks where title = 'Check Fridge: 9.0 °C' and priority = 'urgent') = 1);

insert into jobs(id, company_id, branch_id, kind, number, customer, title, stage, artwork, created_by) values ('dddd1111-6666-0000-0000-000000000001', :'cid', 'dddd1111-2222-0000-0000-000000000001', 'print', 'P-1', 'Ann', 'Posters', 'collected', 'waiting', :own);
select t.check('a job starts at the beginning whatever is sent', (select stage from jobs where number = 'P-1') = 'queued');
select t.denied('nothing is printed before the artwork is approved', $$update jobs set stage = 'printing' where number = 'P-1'$$);
update jobs set artwork = 'approved' where number = 'P-1'; select t.denied('stages can''t be skipped', $$update jobs set stage = 'ready' where number = 'P-1'$$);
update jobs set stage = 'printing' where number = 'P-1'; update jobs set stage = 'finishing' where number = 'P-1'; update jobs set stage = 'ready' where number = 'P-1';
select t.denied('a collection needs a name', $$update jobs set stage = 'collected' where number = 'P-1'$$);
select t.denied('only a finished job can be reprinted', format($$insert into jobs(company_id, branch_id, kind, number, customer, title, stage, parent_id, reason, created_by) values (%L, 'dddd1111-2222-0000-0000-000000000001', 'print', 'P-2', 'Ann', 'Again', 'queued', 'dddd1111-6666-0000-0000-000000000001', 'Smudged', %L)$$, :'cid', :own));
update jobs set stage = 'collected', handed_to = 'Ann' where number = 'P-1'; select t.denied('a finished job is final', $$update jobs set title = 'x y z' where number = 'P-1'$$);
insert into jobs(id, company_id, branch_id, kind, number, customer, title, stage, steps, assignee_id, warranty_months, created_by) values ('dddd1111-6666-0000-0000-000000000003', :'cid', 'dddd1111-2222-0000-0000-000000000001', 'service', 'S-1', 'Bob', 'Fix boiler', 'scheduled', '[{"id":"s1","text":"Isolate gas"}]', :emp, 6, :own);
select t.as_user(:emp); update jobs set stage = 'on_site' where number = 'S-1';
select t.denied('a technician can''t change the price or customer', $$update jobs set price_minor = 1 where number = 'S-1'$$);
select t.denied('a job needs its checklist', $$update jobs set stage = 'done' where number = 'S-1'$$);
update jobs set steps_done = '{s1}' where number = 'S-1'; select t.denied('...and evidence', $$update jobs set stage = 'done' where number = 'S-1'$$);
insert into attachments(company_id, subject_table, subject_id, filename, content_type, size_bytes, data, uploaded_by) values (:'cid', 'jobs', 'dddd1111-6666-0000-0000-000000000003', 'a.png', 'image/png', 1, '\x00', :emp);
update jobs set stage = 'done' where number = 'S-1'; select t.check('finishing starts the warranty', (select warranty_until from jobs where number = 'S-1') = (current_date + interval '6 months')::date);

select t.as_user(:own); insert into suppliers(id, company_id, name) values ('dddd1111-7777-0000-0000-000000000001', :'cid', 'Acme'); insert into catalog_items(id, company_id, supplier_id, sku, name, unit_price_minor) values ('dddd1111-8888-0000-0000-000000000001', :'cid', 'dddd1111-7777-0000-0000-000000000001', 'M', 'Mug', 500);
insert into returns(company_id, branch_id, item_id, description, qty, value_minor, reason, outcome, restocked, created_by) values (:'cid', 'dddd1111-2222-0000-0000-000000000001', 'dddd1111-8888-0000-0000-000000000001', 'Mug', 2, 1000, 'changed_mind', 'refund', true, :own);
select t.check('a sellable return goes back into stock', (select qty from stock_levels where item_id = 'dddd1111-8888-0000-0000-000000000001') = 2);
select t.denied('a faulty one never does', format($$insert into returns(company_id, branch_id, item_id, description, qty, value_minor, reason, outcome, restocked, created_by) values (%L, 'dddd1111-2222-0000-0000-000000000001', 'dddd1111-8888-0000-0000-000000000001', 'Mug', 1, 500, 'faulty', 'refund', true, %L)$$, :'cid', :own));
insert into product_notices(id, company_id, title, kind, due_on, created_by) values ('dddd1111-9999-0000-0000-000000000001', :'cid', 'Recall mugs', 'recall', current_date + 2, :own);
select t.as_user(:emp); select t.check('staff get the names of their branches only', (select array_agg(name) from industry_branches(:'cid')) = array['Pier'] and (select count(*) from branches) = 0);
select t.check('a branch sees notices', (select count(*) from product_notices) = 1);
insert into notice_answers(company_id, notice_id, branch_id, qty_removed, done_by) values (:'cid', 'dddd1111-9999-0000-0000-000000000001', 'dddd1111-2222-0000-0000-000000000001', 3, :emp);
select t.denied('...and answers only for itself', format($$insert into notice_answers(company_id, notice_id, branch_id, done_by) values (%L, 'dddd1111-9999-0000-0000-000000000001', 'dddd1111-2222-0000-0000-000000000002', %L)$$, :'cid', :emp)); select t.denied('...and can''t send notices', format($$insert into product_notices(company_id, title, kind, due_on, created_by) values (%L, 'Fake', 'recall', current_date, %L)$$, :'cid', :emp));
select t.as_user(:own); insert into qualifications(company_id, user_id, subject, expires_on) values (:'cid', :emp, 'Maths', current_date + 30);
select t.denied('a trainer''s qualification must outlast the batch', format($$insert into batches(company_id, branch_id, name, subject, trainer_id, starts_on, ends_on, capacity) values (%L, 'dddd1111-2222-0000-0000-000000000001', 'Long', 'maths', %L, current_date, current_date + 60, 10)$$, :'cid', :emp));
insert into batches(company_id, branch_id, name, subject, trainer_id, starts_on, ends_on, capacity) values (:'cid', 'dddd1111-2222-0000-0000-000000000001', 'Short', 'maths', :emp, current_date, current_date + 20, 10); select t.denied('a batch can''t be overfilled', $$update batches set enrolled = 11$$); select t.denied('...or closed without results', $$update batches set closed = true$$);
select t.as_user(null); select 'industry tests passed' as result;
