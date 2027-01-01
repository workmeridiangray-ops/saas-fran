-- Several approval steps before one of the company's own records reaches a status.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\set own '''cccc4343-0000-0000-0000-000000000001'''
\set mgr '''cccc4343-0000-0000-0000-000000000002'''
\set fin '''cccc4343-0000-0000-0000-000000000003'''
\set emp '''cccc4343-0000-0000-0000-000000000004'''
\set rt '''cccc4343-1111-0000-0000-000000000001'''
\set r1 '''cccc4343-2222-0000-0000-000000000001'''
\set r2 '''cccc4343-2222-0000-0000-000000000002'''
select t.as_user(:emp); select create_company('Steps Other', 'steps-other') as cid2 \gset
select id as their_role from roles where company_id = :'cid2' and name = 'Finance' \gset
select t.as_user(:own); select create_company('Steps Co', 'steps-co') as cid \gset
select id as mgr_role from roles where company_id = :'cid' and name = 'Branch manager' \gset
select id as fin_role from roles where company_id = :'cid' and name = 'Finance' \gset
insert into roles(company_id, name, grants) values (:'cid', 'Record keeper', '[{"resource":"records","actions":["view","create","edit"]}]'), (:'cid', 'Only approves', '[{"resource":"approvals","actions":["view","approve"]}]');
insert into memberships(id, company_id, user_id, status, approval_limit_minor) values ('cccc4343-3333-0000-0000-000000000002', :'cid', :mgr, 'active', 100000), ('cccc4343-3333-0000-0000-000000000003', :'cid', :fin, 'active', 10000000), ('cccc4343-3333-0000-0000-000000000004', :'cid', :emp, 'active', null);
insert into membership_roles(membership_id, role_id, company_id) values ('cccc4343-3333-0000-0000-000000000002', :'mgr_role', :'cid'), ('cccc4343-3333-0000-0000-000000000003', :'fin_role', :'cid');
insert into membership_roles(membership_id, role_id, company_id) select 'cccc4343-3333-0000-0000-000000000003', id, :'cid' from roles where company_id = :'cid' and name = 'Only approves';
insert into membership_roles(membership_id, role_id, company_id) select 'cccc4343-3333-0000-0000-000000000004', id, :'cid' from roles where company_id = :'cid' and name = 'Record keeper';
insert into record_types(id, company_id, slug, singular, plural, statuses, flow) values (:rt, :'cid', 'refits', 'Refit', 'Refits', array['Draft','Agreed','Done'], 'free');
insert into custom_fields(company_id, entity, record_type_id, key, label, kind) values (:'cid', 'records', :rt, 'cost', 'Cost', 'number'), (:'cid', 'records', :rt, 'note', 'Note', 'text');
select t.denied('steps can''t guard the first status', format($$insert into record_approvals(company_id, record_type_id, status, steps) values (%L, 'cccc4343-1111-0000-0000-000000000001', 'Draft', '[{"role_id":"%s"}]')$$, :'cid', :'mgr_role'));
select t.denied('a role of another company is refused', format($$insert into record_approvals(company_id, record_type_id, status, steps) values (%L, 'cccc4343-1111-0000-0000-000000000001', 'Agreed', '[{"role_id":"%s"}]')$$, :'cid', :'their_role'));
select t.denied('the amount must be a number field', format($$insert into record_approvals(company_id, record_type_id, status, amount_key, steps) values (%L, 'cccc4343-1111-0000-0000-000000000001', 'Agreed', 'note', '[{"role_id":"%s"}]')$$, :'cid', :'mgr_role'));
select t.denied('the first step can''t depend on the amount', format($$insert into record_approvals(company_id, record_type_id, status, amount_key, steps) values (%L, 'cccc4343-1111-0000-0000-000000000001', 'Agreed', 'cost', '[{"role_id":"%s","from":5}]')$$, :'cid', :'mgr_role'));
insert into record_approvals(company_id, record_type_id, status, amount_key, steps) values (:'cid', :rt, 'Agreed', 'cost', jsonb_build_array(jsonb_build_object('role_id', :'mgr_role'), jsonb_build_object('role_id', :'fin_role', 'from', 500)));
select t.denied('the amount field can''t be archived while steps use it', $$update custom_fields set archived = true where key = 'cost' and record_type_id = 'cccc4343-1111-0000-0000-000000000001'$$);

select t.as_user(:emp);
select t.denied('someone who only keeps records can''t change the steps', format($$insert into record_approvals(company_id, record_type_id, status, steps) values (%L, 'cccc4343-1111-0000-0000-000000000001', 'Done', '[{"role_id":"%s"}]')$$, :'cid', :'mgr_role'));
insert into records(id, company_id, record_type_id, number, title, status, created_by, custom) values (:r1, :'cid', :rt, 'R-1', 'New counter', '-', :emp, '{"cost":900}'), (:r2, :'cid', :rt, 'R-2', 'Paint', '-', :emp, '{}');
select t.denied('the status can''t be set directly', $$update records set status = 'Agreed' where number = 'R-1' and record_type_id = 'cccc4343-1111-0000-0000-000000000001'$$);
select t.denied('a request needs the amount filled in', format($$insert into approval_requests(company_id, kind, subject_id, title, requester_id, steps, to_status) values (%L, 'record', 'cccc4343-2222-0000-0000-000000000002', 'x', 'cccc4343-0000-0000-0000-000000000004', '[]', 'Agreed')$$, :'cid'));
update records set custom = '{"cost":100}' where id = :r2;
insert into approval_requests(company_id, kind, subject_id, title, amount_minor, requester_id, steps, to_status) values (:'cid', 'record', :r1, 'mine', 1, :emp, '[{"role_id":null,"label":"Me"}]', 'Agreed') returning id as q1 \gset
select t.check('steps, amount and title come from the record, whatever was sent', (select jsonb_array_length(steps) = 2 and steps -> 0 ->> 'label' = 'Branch manager' and amount_minor = 90000 and title = 'R-1 New counter: Agreed' from approval_requests where id = :'q1'));
insert into approval_requests(company_id, kind, subject_id, title, requester_id, steps, to_status) values (:'cid', 'record', :r2, '', :emp, '[]', 'Agreed') returning id as q2 \gset
select t.check('a later step is left out below its amount', (select jsonb_array_length(steps) from approval_requests where id = :'q2') = 1);
select t.denied('a record waiting for approval can''t be changed', $$update records set custom = '{"cost":1}' where id = 'cccc4343-2222-0000-0000-000000000001'$$);
select t.denied('nor sent twice', format($$insert into approval_requests(company_id, kind, subject_id, title, requester_id, steps, to_status) values (%L, 'record', 'cccc4343-2222-0000-0000-000000000001', '', 'cccc4343-0000-0000-0000-000000000004', '[]', 'Agreed')$$, :'cid'));
select t.denied('the target can''t be changed afterwards', format($$update approval_requests set to_status = 'Done' where id = %L$$, :'q1'));

select t.as_user(:fin);
select t.denied('the second step can''t go first', format($$insert into approval_decisions(company_id, request_id, step, decided_by, outcome) values (%L, %L, 0, 'cccc4343-0000-0000-0000-000000000003', 'approved')$$, :'cid', :'q1'));
select t.as_user(:mgr); insert into approval_decisions(company_id, request_id, step, decided_by, outcome) values (:'cid', :'q1', 0, :mgr, 'approved'), (:'cid', :'q2', 0, :mgr, 'approved');
select t.as_user(null);
select t.check('one step of two leaves it where it was', (select status from records where id = :r1) = 'Draft');
select t.check('a one-step request moves it', (select status from records where id = :r2) = 'Agreed');
select t.check('the next approver is told', exists (select 1 from notifications where user_id = :fin and title = 'Approval needed: R-1 New counter: Agreed'));
select t.as_user(:fin);
select t.check('an approver who can''t open records still sees this one', (select count(*) from records where id = :r1) = 0 and (select title = 'New counter' and custom ->> 'cost' = '900' from approval_record(:'q1')));
insert into approval_decisions(company_id, request_id, step, decided_by, outcome) values (:'cid', :'q1', 1, :fin, 'approved');
select t.as_user(:emp);
select t.check('the last step moves it', (select status from records where id = :r1) = 'Agreed');
update records set status = 'Draft' where id = :r1;
select t.denied('an old approval can''t be used again', $$update records set status = 'Agreed' where id = 'cccc4343-2222-0000-0000-000000000001'$$);
insert into approval_requests(company_id, kind, subject_id, title, requester_id, steps, to_status) values (:'cid', 'record', :r1, '', :emp, '[]', 'Agreed') returning id as q3 \gset
select t.as_user(:mgr); insert into approval_decisions(company_id, request_id, step, decided_by, outcome, reason) values (:'cid', :'q3', 0, :mgr, 'rejected', 'Too dear');
select t.as_user(:emp); select t.check('a refusal leaves it where it was, and it can be changed again', (select status from records where id = :r1) = 'Draft' and t.affected($$update records set custom = '{"cost":400}' where id = 'cccc4343-2222-0000-0000-000000000001'$$) = 1);
insert into approval_requests(company_id, kind, subject_id, title, requester_id, steps, to_status) values (:'cid', 'record', :r1, '', :emp, '[]', 'Agreed') returning id as q4 \gset
update approval_requests set status = 'cancelled' where id = :'q4';
select t.check('withdrawing unlocks it', t.affected($$update records set title = 'Counter' where id = 'cccc4343-2222-0000-0000-000000000001'$$) = 1);
select t.as_user(null);
select 'record approval steps tests passed' as result;
