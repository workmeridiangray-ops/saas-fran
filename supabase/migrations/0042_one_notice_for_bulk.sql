-- Several tickets given to someone at once: the page sends one notice with the number of tickets, so each ticket stays quiet.
create or replace function app.tell_ticket_people() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if new.assignee_id is not null and current_setting('app.bulk', true) = '1' then return null; end if;
  if new.assignee_id is not null then
    if new.assignee_id is distinct from auth.uid() and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then insert into notifications(company_id, user_id, title, body, href) values (new.company_id, new.assignee_id, 'Ticket for you: ' || left(new.title, 180), new.number, '/tickets/' || new.id); end if;
  elsif new.department_id is not null and (tg_op = 'INSERT' or new.department_id is distinct from old.department_id) then
    insert into notifications(company_id, user_id, title, body, href) select distinct new.company_id, m.user_id, 'Ticket for your department: ' || left(new.title, 170), new.number, '/tickets/' || new.id
      from memberships m join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id cross join lateral jsonb_array_elements(r.grants) g
     where m.company_id = new.company_id and m.status = 'active' and new.department_id = any (m.department_ids) and m.user_id is distinct from auth.uid() and app.member_covers(new.company_id, m.user_id, new.branch_id) and g->>'resource' in ('*', 'tickets') and (g->'actions' = '"*"'::jsonb or g->'actions' ? 'edit');
  end if; return null; end $$;
