-- Conditional fields, links, approvals and automatic actions.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''aaaa1111-0000-0000-0000-000000000001'''
\set mgr '''aaaa1111-0000-0000-0000-000000000002'''
\set oth '''aaaa1111-0000-0000-0000-000000000003'''
select t.as_user(:oth); select create_company('Logic Other', 'logic-other') as cid2 \gset
insert into record_types(id, company_id, slug, singular, plural, statuses) values ('aaaa1111-1111-0000-0000-0000000000ff', :'cid2', 'theirs', 'Their', 'Theirs', array['A','B']);
select t.as_user(:own); select create_company('Logic Co', 'logic-co') as cid \gset
insert into record_types(id, company_id, slug, singular, plural, statuses, flow, approve_statuses) values ('aaaa1111-1111-0000-0000-000000000001', :'cid', 'visit', 'Visit', 'Visits', array['Planned','Done','Signed off'], 'free', array['Signed off']), ('aaaa1111-1111-0000-0000-000000000002', :'cid', 'site', 'Site', 'Sites', array['Open','Shut'], 'free', '{}');
insert into custom_fields(company_id, entity, record_type_id, key, label, kind) values (:'cid', 'records', 'aaaa1111-1111-0000-0000-000000000001', 'gas', 'Gas on site', 'checkbox');
insert into custom_fields(company_id, entity, record_type_id, key, label, kind, required, show_if_key, show_if_value) values (:'cid', 'records', 'aaaa1111-1111-0000-0000-000000000001', 'cert', 'Certificate', 'text', true, 'gas', 'true');
insert into custom_fields(company_id, entity, record_type_id, key, label, kind) values (:'cid', 'records', 'aaaa1111-1111-0000-0000-000000000001', 'closed_on', 'Closed on', 'date'), (:'cid', 'records', 'aaaa1111-1111-0000-0000-000000000001', 'note', 'Note', 'text');
insert into custom_fields(company_id, entity, record_type_id, key, label, kind, link_type_id) values (:'cid', 'records', 'aaaa1111-1111-0000-0000-000000000001', 'site', 'Site', 'link', 'aaaa1111-1111-0000-0000-000000000002');
select t.denied('a condition can''t point at a text field', $$update custom_fields set show_if_key = 'note', show_if_value = 'x' where key = 'closed_on'$$);
select t.denied('conditions can''t chain into a loop', $$update custom_fields set show_if_key = 'cert', show_if_value = 'x' where key = 'gas'$$);
select t.denied('a field others depend on can''t be archived', $$update custom_fields set archived = true where key = 'gas'$$);
select t.denied('a link can''t point at another company''s type', format($$insert into custom_fields(company_id, entity, key, label, kind, link_type_id) values (%L, 'tasks', 'bad', 'Bad', 'link', 'aaaa1111-1111-0000-0000-0000000000ff')$$, :'cid'));

insert into records(id, company_id, record_type_id, number, title, status, created_by) values ('aaaa1111-2222-0000-0000-000000000002', :'cid', 'aaaa1111-1111-0000-0000-000000000002', 'S-1', 'Pier', '-', :own);
insert into records(id, company_id, record_type_id, number, title, status, created_by, custom) values ('aaaa1111-2222-0000-0000-000000000001', :'cid', 'aaaa1111-1111-0000-0000-000000000001', 'V-1', 'First visit', '-', :own, '{"gas":false,"note":"keep me","site":"aaaa1111-2222-0000-0000-000000000002"}');
select t.check('a hidden field isn''t required', true);
select t.denied('...is required once it applies', $$update records set custom = custom || '{"gas":true}' where number = 'V-1'$$);
select t.denied('...and can''t hold a value while it doesn''t', $$update records set custom = custom || '{"cert":"X"}' where number = 'V-1'$$);
select t.denied('a link must lead somewhere real', $$update records set custom = custom || '{"site":"aaaa1111-2222-0000-0000-000000000009"}' where number = 'V-1'$$);
update custom_fields set archived = true where key = 'note';
update records set custom = '{"gas":true,"cert":"C-9"}' where number = 'V-1';
select t.check('editing a record keeps the values of archived fields', (select custom ->> 'note' from records where number = 'V-1') = 'keep me');

select id as mgr_role from roles where company_id = :'cid' and name = 'Branch manager' \gset
update roles set grants = grants || '[{"resource":"records","actions":["view","edit"]}]' where id = :'mgr_role';
select t.as_user(null);
insert into memberships(id, company_id, user_id, status) values ('aaaa1111-3333-0000-0000-000000000001', :'cid', :mgr, 'active');
insert into membership_roles(membership_id, role_id, company_id) values ('aaaa1111-3333-0000-0000-000000000001', :'mgr_role', :'cid');
select t.as_user(:own);
insert into automations(company_id, record_type_id, on_status, action, role_id) values (:'cid', 'aaaa1111-1111-0000-0000-000000000001', 'Done', 'notify_role', :'mgr_role');
insert into automations(company_id, record_type_id, on_status, action, message, assignee_id, due_days) values (:'cid', 'aaaa1111-1111-0000-0000-000000000001', 'Done', 'create_task', 'Review {number}', :mgr, 3);
insert into automations(company_id, record_type_id, on_status, action, field_key, field_value) values (:'cid', 'aaaa1111-1111-0000-0000-000000000001', 'Done', 'set_field', 'closed_on', '"today"');
select t.denied('an action needs a real status', format($$insert into automations(company_id, record_type_id, on_status, action) values (%L, 'aaaa1111-1111-0000-0000-000000000001', 'Nope', 'notify_creator')$$, :'cid'));
select t.denied('...and a value that fits the field', format($$insert into automations(company_id, record_type_id, on_status, action, field_key, field_value) values (%L, 'aaaa1111-1111-0000-0000-000000000001', 'Done', 'set_field', 'gas', '"maybe"')$$, :'cid'));
update records set status = 'Done' where number = 'V-1';
select t.check('a task is created from the rule', (select title from tasks where company_id = :'cid') = 'Review V-1' and (select assignee_id from tasks where company_id = :'cid') = :mgr);
select t.check('the field is filled in', (select custom ->> 'closed_on' from records where number = 'V-1') = to_char(now(), 'YYYY-MM-DD'));
update records set status = 'Planned' where number = 'V-1'; update records set status = 'Done' where number = 'V-1';
select t.check('going back and forth doesn''t pile up tasks', (select count(*) from tasks where company_id = :'cid') = 1);
insert into custom_fields(company_id, entity, key, label, kind, required) values (:'cid', 'tasks', 'code', 'Cost code', 'text', true);
update tasks set status = 'cancelled', custom = '{"code":"x"}' where company_id = :'cid';
update records set status = 'Planned' where number = 'V-1'; update records set status = 'Done' where number = 'V-1';
select t.check('an action that fails is recorded and the status still changes', (select status from records where number = 'V-1') = 'Done' and exists (select 1 from automation_runs where not ok and detail like '%Cost code is required%'));
select t.as_user(:mgr);
select t.check('the role was told', (select count(*) from notifications where title like 'Visit V-1 is now Done') >= 1);
select t.denied('a status that needs approval refuses someone without it', $$update records set status = 'Signed off' where number = 'V-1'$$);
select t.denied('...and they can''t add automatic actions', format($$insert into automations(company_id, record_type_id, on_status, action) values (%L, 'aaaa1111-1111-0000-0000-000000000001', 'Done', 'notify_creator')$$, :'cid'));
select t.as_user(:own); update records set status = 'Signed off' where number = 'V-1';
select t.check('someone who can approve moves it', (select status from records where number = 'V-1') = 'Signed off');
select t.as_user(:oth); select t.check('another company sees none of it', (select count(*) from automations) + (select count(*) from automation_runs) = 0);
select t.as_user(null); select 'studio logic tests passed' as result;
