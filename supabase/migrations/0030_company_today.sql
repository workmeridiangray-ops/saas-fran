-- "Today" is the company's own date, not the server's. At 7pm on 31 December in New York it is already January in UTC, so the
-- server's date would let December's pay be approved with hours of the month still to work.
create or replace function app.today(p_company uuid) returns date language sql stable security definer set search_path = public as
$$ select (now() at time zone coalesce((select timezone from companies where id = p_company), 'UTC'))::date $$;
revoke all on function app.today(uuid) from public;
grant execute on function app.today(uuid) to authenticated;

-- The functions below stay as they were except for where they get the date. A missing one stops the migration.
do $$
declare x record; src text;
begin
  for x in select * from (values
    ('public.pay_run_approve', 'r.company_id'), ('public.campaign_results', 'c.company_id'), ('public.portal_plan_delivery', 'o.company_id'),
    ('public.reserve_territory', 't.company_id'), ('public.sign_agreement', 'g.company_id'), ('public.terminate_agreement', 'g.company_id'),
    ('app.guard_job', 'new.company_id')) v(fn, company)
  loop
    src := pg_get_functiondef(x.fn::regproc);
    if src !~ '\mcurrent_date\M' then raise exception using message = x.fn || ' no longer uses current_date'; end if;
    execute regexp_replace(src, '\mcurrent_date\M', format('app.today(%s)', x.company), 'g');
  end loop;
end $$;
