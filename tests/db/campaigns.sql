-- Campaigns: approval by someone else, branch scope, proof, results.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''cccc1111-0000-0000-0000-000000000001'''
\set mk '''cccc1111-0000-0000-0000-000000000002'''
\set bm '''cccc1111-0000-0000-0000-000000000003'''
select t.as_user(:own); select create_company('Camp Co', 'camp-co') as cid \gset
insert into branches(id, company_id, name, code, status) values ('cccc1111-2222-0000-0000-000000000001', :'cid', 'Pier', 'P1', 'active'), ('cccc1111-2222-0000-0000-000000000002', :'cid', 'Hill', 'H1', 'active');
insert into roles(id, company_id, name, grants) values ('cccc1111-4444-0000-0000-000000000001', :'cid', 'Marketing', '[{"resource":"marketing","actions":["view","create","edit"]},{"resource":"branches","actions":["view"]}]');
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
select t.check('new branch managers can take part in campaigns', (select grants @> '[{"resource":"marketing"}]' from roles where id = :'rm'));
select t.as_user(null);
insert into memberships(id, company_id, user_id, status, branch_ids) values ('cccc1111-3333-0000-0000-000000000002', :'cid', :mk, 'active', '{}'), ('cccc1111-3333-0000-0000-000000000003', :'cid', :bm, 'active', '{cccc1111-2222-0000-0000-000000000001}');
insert into membership_roles(membership_id, role_id, company_id) values ('cccc1111-3333-0000-0000-000000000002', 'cccc1111-4444-0000-0000-000000000001', :'cid'), ('cccc1111-3333-0000-0000-000000000003', :'rm', :'cid');
select t.as_user(:mk);
insert into campaigns(id, company_id, name, starts_on, ends_on, steps, created_by) values ('cccc1111-5555-0000-0000-000000000001', :'cid', 'Spring', current_date, current_date + 10, '[{"id":"s1","text":"Poster","proof":true},{"id":"s2","text":"Brief","proof":false}]', :mk);
select t.denied('a campaign needs branches before review', $$update campaigns set status = 'in_review'$$);
insert into campaign_branches(id, company_id, campaign_id, branch_id) values ('cccc1111-6666-0000-0000-000000000001', :'cid', 'cccc1111-5555-0000-0000-000000000001', 'cccc1111-2222-0000-0000-000000000001'), ('cccc1111-6666-0000-0000-000000000002', :'cid', 'cccc1111-5555-0000-0000-000000000001', 'cccc1111-2222-0000-0000-000000000002');
select t.as_user(:bm); select t.check('a branch sees nothing before approval', (select count(*) from campaigns) = 0);
select t.as_user(:mk); update campaigns set status = 'in_review'; select t.denied('the author can''t approve', $$update campaigns set status = 'approved'$$);
select t.as_user(:own); update campaigns set status = 'approved' where name = 'Spring';
select t.denied('an approved brief is fixed', $$update campaigns set brief = 'changed'$$);
select t.as_user(:bm);
select t.check('a branch sees the campaign and only its own part', (select count(*) from campaigns) = 1 and (select count(*) from campaign_branches) = 1 and (select count(*) from notifications where title = 'New campaign: Spring') = 1);
select t.denied('it can''t act for another branch', $$select campaign_respond('cccc1111-6666-0000-0000-000000000002', true, '')$$);
select campaign_respond('cccc1111-6666-0000-0000-000000000001', true, 'Spanish poster');
select t.denied('it can''t approve its own change', $$select campaign_decide_change('cccc1111-6666-0000-0000-000000000001', true, '')$$);
select t.denied('work waits for the decision', $$select campaign_step('cccc1111-6666-0000-0000-000000000001', 's2', '')$$);
select t.as_user(:own); select campaign_decide_change('cccc1111-6666-0000-0000-000000000001', true, 'Fine');
select t.as_user(:bm);
select t.denied('a step with proof needs a file', $$select campaign_step('cccc1111-6666-0000-0000-000000000001', 's1', '')$$);
insert into attachments(company_id, subject_table, subject_id, filename, content_type, size_bytes, data, uploaded_by) values (:'cid', 'campaign_branches', 'cccc1111-6666-0000-0000-000000000001', 'p.png', 'image/png', 1, '\x00', :bm);
select campaign_step('cccc1111-6666-0000-0000-000000000001', 's1', 'up');
select t.denied('results wait for every step', $$select campaign_results('cccc1111-6666-0000-0000-000000000001', 5, 100, 10, '')$$);
select campaign_step('cccc1111-6666-0000-0000-000000000001', 's2', ''); select campaign_results('cccc1111-6666-0000-0000-000000000001', 5, 100, 10, 'good');
select t.check('results are in', (select leads from campaign_branches) = 5);
select t.denied('nobody edits a branch''s part directly', $$update campaign_branches set leads = 999$$);
select t.as_user(null); select 'campaign tests passed' as result;
