-- Runs last: every company the other tests filled must be deletable, and nothing of it may remain. New tables are covered without editing this file.
\set ON_ERROR_STOP on
set client_min_messages = warning;
select t.as_user(null);
create temp table gone as select id from companies;
select t.check('the other tests left companies to purge', (select count(*) from gone) >= 5);
update companies set status = 'closing', closing_at = now() - interval '200 days';
select t.check('every company purges', app.purge_closed_companies(90) = (select count(*) from gone));
do $$ declare r record; n bigint; begin
  for r in select k.relname from pg_class k join pg_namespace s on s.oid = k.relnamespace join pg_attribute a on a.attrelid = k.oid and a.attname = 'company_id' and not a.attisdropped where s.nspname = 'public' and k.relkind = 'r' and k.relname not in ('audit_log','retained_invoices') loop
    execute format('select count(*) from public.%I where company_id in (select id from gone)', r.relname) into n; if n > 0 then raise exception 'FAILED: % rows left in %', n, r.relname; end if;
  end loop; end $$;
select 'purge-everything tests passed' as result;
