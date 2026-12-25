-- Custom record types: fields, status workflow and isolation.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''88888888-0000-0000-0000-000000000001'''
\set oth '''88888888-0000-0000-0000-000000000002'''
\set emp '''88888888-0000-0000-0000-000000000003'''

select t.as_user(:own);
select create_company('Records Co', 'records-test-co') as cid \gset
select t.as_user(:oth);
select create_company('Records Other', 'records-other-co') as cid2 \gset
select t.as_user(:own);
insert into record_types(id, company_id, slug, singular, plural, statuses, flow) values ('88888888-1111-0000-0000-000000000001', :'cid', 'equipment-check', 'Equipment check', 'Equipment checks', array['Open','Checked','Done'], 'sequential');
insert into record_types(id, company_id, slug, singular, plural, statuses, flow) values ('88888888-1111-0000-0000-000000000002', :'cid', 'note', 'Note', 'Notes', array['Draft','Final'], 'free');
select t.denied('a type needs two statuses', format($$insert into record_types(company_id, slug, singular, plural, statuses) values (%L, 'solo', 'Solo', 'Solos', array['Only'])$$, :'cid'));
select t.denied('an address is unique per company', format($$insert into record_types(company_id, slug, singular, plural, statuses) values (%L, 'note', 'Note 2', 'Notes 2', array['A','B'])$$, :'cid'));
insert into custom_fields(company_id, entity, record_type_id, key, label, kind, required) values (:'cid', 'records', '88888888-1111-0000-0000-000000000001', 'serial', 'Serial number', 'text', true);
select t.denied('a record-type field must name its type', format($$insert into custom_fields(company_id, entity, key, label, kind) values (%L, 'records', 'x1', 'Loose', 'text')$$, :'cid'));
select t.denied('a branch field cannot name a type', format($$insert into custom_fields(company_id, entity, record_type_id, key, label, kind) values (%L, 'tasks', '88888888-1111-0000-0000-000000000001', 'x2', 'Wrong', 'text')$$, :'cid'));
insert into custom_fields(company_id, entity, record_type_id, key, label, kind) values (:'cid', 'records', '88888888-1111-0000-0000-000000000002', 'serial', 'Same key, other type', 'text');
select t.check('two types can use the same field key', true);

select t.denied('a required field of the type must be filled', format($$insert into records(company_id, record_type_id, number, title, status, created_by) values (%L, '88888888-1111-0000-0000-000000000001', 'EQ-1', 'Walk-in freezer', 'Done', %L)$$, :'cid', :'own'));
insert into records(id, company_id, record_type_id, number, title, status, created_by, custom) values ('88888888-2222-0000-0000-000000000001', :'cid', '88888888-1111-0000-0000-000000000001', 'EQ-1', 'Walk-in freezer', 'Done', :own, '{"serial":"A-17"}');
select t.check('a new record always starts at the first status', (select status from records where number = 'EQ-1') = 'Open');
select t.denied('another type''s field is not accepted', $$update records set custom = '{"serial":"A-17","other":1}' where number = 'EQ-1'$$);
select t.denied('sequential: cannot skip a step', $$update records set status = 'Done' where number = 'EQ-1'$$);
update records set status = 'Checked' where number = 'EQ-1';
update records set status = 'Done' where number = 'EQ-1';
update records set status = 'Checked' where number = 'EQ-1';
select t.check('sequential: moves forward and back one step', (select status from records where number = 'EQ-1') = 'Checked');
select t.denied('a record cannot change type', $$update records set record_type_id = '88888888-1111-0000-0000-000000000002' where number = 'EQ-1'$$);
insert into records(company_id, record_type_id, number, title, created_by, status, custom) values (:'cid', '88888888-1111-0000-0000-000000000002', 'NT-1', 'Free note', :own, 'Draft', '{}');
update records set status = 'Final' where number = 'NT-1';
select t.check('free flow moves anywhere', (select status from records where number = 'NT-1') = 'Final');
select t.denied('statuses cannot be renamed', $$update record_types set statuses = array['Open','Checked','Finished'] where slug = 'equipment-check'$$);
update record_types set statuses = array['Open','Checked','Done','Archived'] where slug = 'equipment-check';
select t.check('statuses can be added at the end', cardinality((select statuses from record_types where slug = 'equipment-check')) = 4);
select t.denied('a type''s address cannot change', $$update record_types set slug = 'renamed' where slug = 'note'$$);
update record_types set archived = true where slug = 'note';
select t.denied('an archived type takes no new records', format($$insert into records(company_id, record_type_id, number, title, created_by, status, custom) values (%L, '88888888-1111-0000-0000-000000000002', 'NT-2', 'Late note', %L, 'Draft', '{}')$$, :'cid', :'own'));

select t.as_user(:oth);
select t.check('another company sees no types or records', (select count(*) from record_types) + (select count(*) from records) = 0);
select t.denied('...and cannot add records to our type', format($$insert into records(company_id, record_type_id, number, title, created_by, status, custom) values (%L, '88888888-1111-0000-0000-000000000001', 'EQ-9', 'Sneaky', %L, 'Open', '{}')$$, :'cid2', :'oth'));
select t.as_user(null);
insert into memberships(id, company_id, user_id, status) values ('88888888-3333-0000-0000-0000000000a1', :'cid', :emp, 'active');
select id as emp_role from roles where company_id = :'cid' and name = 'Employee' \gset
insert into membership_roles(membership_id, role_id, company_id) values ('88888888-3333-0000-0000-0000000000a1', :'emp_role', :'cid');
select t.as_user(:emp);
select t.check('a member without a records grant sees no records but can read the types', (select count(*) from records) = 0 and (select count(*) from record_types) = 2);
select t.denied('...and cannot create records', format($$insert into records(company_id, record_type_id, number, title, created_by, status, custom) values (%L, '88888888-1111-0000-0000-000000000002', 'NT-3', 'No', %L, 'Draft', '{}')$$, :'cid', :'emp'));
select t.check('...or change types', t.affected($$update record_types set plural = 'Hacked'$$) = 0);
select t.as_user(null);
select 'record type tests passed' as result;
