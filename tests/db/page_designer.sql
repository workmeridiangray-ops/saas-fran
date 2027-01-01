-- Pages a company designs, and its own record layouts.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''dddd4545-0000-0000-0000-000000000001'''
\set emp '''dddd4545-0000-0000-0000-000000000002'''
\set mgr '''dddd4545-0000-0000-0000-000000000003'''
\set sup '''dddd4545-0000-0000-0000-000000000004'''
\set oth '''dddd4545-0000-0000-0000-000000000005'''
\set p1 '''dddd4545-1111-0000-0000-000000000001'''
\set p2 '''dddd4545-1111-0000-0000-000000000002'''
select t.as_user(:oth); select create_company('Pages Other', 'pages-other') as cid2 \gset
select id as their_role from roles where company_id = :'cid2' limit 1 \gset
select t.as_user(:own); select create_company('Pages Co', 'pages-co') as cid \gset
select id as emp_role from roles where company_id = :'cid' and name = 'Employee' \gset
select id as mgr_role from roles where company_id = :'cid' and name = 'Branch manager' \gset
insert into suppliers(id, company_id, name) values ('dddd4545-5555-0000-0000-000000000001', :'cid', 'Outside Ltd');
insert into memberships(id, company_id, user_id, status) values ('dddd4545-3333-0000-0000-000000000002', :'cid', :emp, 'active'), ('dddd4545-3333-0000-0000-000000000003', :'cid', :mgr, 'active');
insert into memberships(id, company_id, user_id, status, external_kind, supplier_id) values ('dddd4545-3333-0000-0000-000000000004', :'cid', :sup, 'active', 'supplier', 'dddd4545-5555-0000-0000-000000000001');
insert into membership_roles(membership_id, role_id, company_id) values ('dddd4545-3333-0000-0000-000000000002', :'emp_role', :'cid'), ('dddd4545-3333-0000-0000-000000000003', :'mgr_role', :'cid');
insert into company_pages(id, company_id, slug, title, created_by, draft) values (:p1, :'cid', 'welcome', 'Welcome', :own, '[{"kind":"heading","text":"Hi"}]'), (:p2, :'cid', 'managers', 'Managers', :own, '[{"kind":"line"}]');
update company_pages set role_ids = array[:'mgr_role'::uuid], live = draft where id = :p2;
select t.denied('another company''s role is refused', format($$update company_pages set role_ids = array[%L::uuid] where slug = 'managers'$$, :'their_role'));
select t.denied('blocks must be a list', $$update company_pages set draft = '{}' where slug = 'welcome'$$);
select t.denied('...of things with a kind', $$update company_pages set draft = '[1]' where slug = 'welcome'$$);
select t.denied('...and not too many', $$update company_pages set draft = (select jsonb_agg('{"kind":"line"}'::jsonb) from generate_series(1, 61)) where slug = 'welcome'$$);
select t.denied('an address never changes, so links keep working', $$update company_pages set slug = 'other' where slug = 'welcome'$$);
insert into attachments(id, company_id, subject_table, subject_id, filename, content_type, size_bytes, data, uploaded_by) values ('dddd4545-6666-0000-0000-000000000001', :'cid', 'company_pages', :p1, 'a.png', 'image/png', 1, 'x', :own);
select t.denied('only pictures go on a page', format($$insert into attachments(company_id, subject_table, subject_id, filename, content_type, size_bytes, data, uploaded_by) values (%L, 'company_pages', 'dddd4545-1111-0000-0000-000000000001', 'a.pdf', 'application/pdf', 1, 'x', 'dddd4545-0000-0000-0000-000000000001')$$, :'cid'));
select t.as_user(:emp);
select t.check('staff see neither a draft, its picture nor a page for another role', (select count(*) from company_pages) = 0 and (select count(*) from attachments where subject_table = 'company_pages') = 0);
select t.as_user(:mgr); select t.check('the role it''s for sees it', (select string_agg(slug, ',') from company_pages) = 'managers');
select t.as_user(:own); update company_pages set live = draft where id = :p1;
select t.check('publishing records who and when', (select published_by = :own and published_at is not null from company_pages where id = :p1));
select t.as_user(:emp);
select t.check('once published, staff see the page and its picture', (select string_agg(slug, ',') from company_pages) = 'welcome' and (select count(*) from attachments where subject_table = 'company_pages') = 1);
select t.check('staff can''t change or delete it', t.affected($$update company_pages set live = '[]'$$) = 0 and t.affected($$delete from company_pages$$) = 0);
select t.denied('nor add a page', format($$insert into company_pages(company_id, slug, title, created_by) values (%L, 'mine', 'Mine', 'dddd4545-0000-0000-0000-000000000002')$$, :'cid'));
select t.denied('nor a picture to one', format($$insert into attachments(company_id, subject_table, subject_id, filename, content_type, size_bytes, data, uploaded_by) values (%L, 'company_pages', 'dddd4545-1111-0000-0000-000000000001', 'a.png', 'image/png', 1, 'x', 'dddd4545-0000-0000-0000-000000000002')$$, :'cid'));
select t.as_user(:sup); select t.check('an outside supplier never sees them', (select count(*) from company_pages) = 0);
select t.as_user(:oth); select t.check('nor does another company', (select count(*) from company_pages) = 0);
select t.as_user(:own); delete from company_pages where id = :p1; select t.as_user(null);
select t.check('deleting a page deletes its pictures', not exists (select 1 from attachments where subject_id = :p1));
select t.as_user(:own); insert into record_types(company_id, slug, singular, plural, statuses) values (:'cid', 'visits', 'Visit', 'Visits', array['A','B']);
select t.denied('a record layout must be a list too', $$update record_types set layout = '"x"' where slug = 'visits'$$);
select t.check('a layout is saved', t.affected($$update record_types set layout = '[{"kind":"heading","text":"One"}]' where slug = 'visits'$$) = 1);
select t.as_user(null);
select 'page designer tests passed' as result;
