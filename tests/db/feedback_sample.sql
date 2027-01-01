-- Customer feedback by branch, branch positions, and the sample workspace.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''eeee3737-0000-0000-0000-000000000001'''
\set mgr '''eeee3737-0000-0000-0000-000000000002'''
\set oth '''eeee3737-0000-0000-0000-000000000003'''
select t.as_user(:own); select create_company('Feed Co', 'feed-co') as cid \gset
select id as rm from roles where company_id = :'cid' and name = 'Branch manager' \gset
insert into branches(company_id, name, code, status) values (:'cid', 'North', 'F1', 'active') returning id as b1 \gset
insert into branches(company_id, name, code, status) values (:'cid', 'South', 'F2', 'active') returning id as b2 \gset
select t.as_user(null);
insert into profiles(id, display_name, email) values (:own, 'Oz', 'oz37@example.com'), (:mgr, 'Mo', 'mo37@example.com'), (:oth, 'Ot', 'ot37@example.com') on conflict (id) do nothing;
insert into memberships(id, company_id, user_id, status, branch_ids) values ('eeee3737-3333-0000-0000-000000000002', :'cid', :mgr, 'active', array[:'b1'::uuid]); insert into membership_roles(membership_id, role_id, company_id) values ('eeee3737-3333-0000-0000-000000000002', :'rm', :'cid');

select t.as_user(:own);
update branches set latitude = 40.7, longitude = -74 where id = :'b1';
select t.denied('a position needs both numbers', format('update branches set latitude = null where id = %L', :'b1')); select t.denied('a latitude past the pole', format('update branches set latitude = 91 where id = %L', :'b1'));
insert into surveys(company_id, name, question, questions, created_by) values (:'cid', 'After a visit', 'How was your visit?', '[{"id":"q1","text":"Was it clean?","kind":"yes_no"}]', :own) returning id as s \gset
select t.denied('opening for no branch', format('select open_survey(%L, %L)', :'s', '{}')); select open_survey(:'s', array[:'b1', :'b2']::uuid[]);
select t.denied('changing questions once open', format('update surveys set question = %L where id = %L', 'Something else?', :'s')); update surveys set name = 'After each visit' where id = :'s';
select t.denied('opening by writing the status', format('update surveys set status = %L where id = %L', 'draft', :'s')); select t.denied('answering as a signed-in user', format('select app.submit_feedback(%L, 5, %L, %L, %L)', 'x', '{}', '', ''));
select t.as_user(null);
select token as t1 from survey_links where survey_id = :'s' and branch_id = :'b1' \gset
select token as t2 from survey_links where survey_id = :'s' and branch_id = :'b2' \gset
select t.check('the public page shows the branch', (select branch from app.feedback_page(:'t1')) = 'North'); select t.check('a wrong link shows nothing', not exists (select 1 from app.feedback_page('nope')));
select t.check('a good score', app.submit_feedback(:'t1', 5, '{"q1":"yes"}', 'Lovely', '') = 'ok'); select t.check('a low score', app.submit_feedback(:'t1', 1, '{}', 'Cold food', 'ann@example.com') = 'ok'); select t.check('another branch', app.submit_feedback(:'t2', 2, '{}', 'Slow', '') = 'ok');
select t.check('the manager hears about their branch only', (select array_agg(title) from notifications where company_id = :'cid' and user_id = :mgr) = array['Low score at North: 1 of 5']);
select t.check('the owner hears about both', (select count(*) from notifications where company_id = :'cid' and user_id = :own) = 2);
select id as r1 from survey_responses where survey_id = :'s' and score = 1 \gset
select id as r2 from survey_responses where survey_id = :'s' and score = 2 \gset
select t.as_user(:mgr);
select t.check('a manager sees their own branch', (select count(*) from survey_responses) = 2 and (select count(*) from survey_links) = 1 and (select count(*) from surveys) = 1);
select t.denied('another branch''s answer', format('select resolve_feedback(%L, %L, false)', :'r2', 'Called them')); select t.denied('no note', format('select resolve_feedback(%L, %L, false)', :'r1', '')); select t.denied('editing an answer', format('update survey_responses set score = 5 where id = %L', :'r1'));
select t.denied('a limited manager closing it', format('select close_survey(%L)', :'s')); select resolve_feedback(:'r1', 'Called and refunded', true);
select t.check('dealt with, and the contact removed', (select resolved_by = :mgr and contact = '' from survey_responses where id = :'r1')); select t.denied('twice', format('select resolve_feedback(%L, %L, false)', :'r1', 'Again'));
select t.as_user(null); insert into survey_responses(company_id, survey_id, branch_id, score) select :'cid', :'s', :'b2', 5 from generate_series(1, 29);
select t.check('too many at once', app.submit_feedback(:'t2', 5, '{}', '', '') = 'limit'); select t.as_user(:own); select close_survey(:'s'); select t.as_user(null); select t.check('closed', app.submit_feedback(:'t1', 5, '{}', '', '') = 'closed');
select t.as_user(:oth); select t.check('another company sees none of it', not exists (select 1 from surveys) and not exists (select 1 from survey_responses) and not exists (select 1 from survey_links));

select create_sample_company('Sample', 'sample-37', 'US', 'USD', 'UTC') as smp \gset
select t.check('it is a sample on a trial', (select is_sample_data and status = 'trial' from companies where id = :'smp')); select t.denied('a second sample', 'select create_sample_company(''S2'', ''sample-38'', ''US'', ''USD'', ''UTC'')');
select t.denied('inviting into a sample', format('insert into invitations(company_id, email, role_id, invited_by) select %L, %L, id, %L from roles where company_id = %L and name = %L', :'smp', 'x@example.com', 'eeee3737-0000-0000-0000-000000000003', :'smp', 'Employee'));
select t.denied('turning a sample into a real company', format('update companies set is_sample_data = false where id = %L', :'smp'));
select t.as_user(:own); select t.denied('turning a real company into a sample', format('update companies set is_sample_data = true where id = %L', :'cid')); select t.denied('deleting a real company this way', format('select delete_sample_company(%L)', :'cid')); select t.denied('deleting someone else''s sample', format('select delete_sample_company(%L)', :'smp')); select t.denied('purging directly', format('select app.purge_company(%L)', :'cid'));
select t.as_user(:oth); insert into branches(company_id, name, code, status) values (:'smp', 'Demo', 'D1', 'active'); select delete_sample_company(:'smp'); select t.as_user(null);
select t.check('the sample is gone and nothing else is', not exists (select 1 from companies where id = :'smp') and not exists (select 1 from branches where company_id = :'smp') and exists (select 1 from companies where id = :'cid') and coalesce(current_setting('app.purging', true), '') <> 'on');
select 'feedback and sample tests passed';
