-- The purge used a hand-kept list of tables, so a company that had used newer features could not be deleted.
-- It now finds every table that holds company rows and empties them in whatever order the foreign keys allow.
create or replace function app.purge_closed_companies(p_retention_days int default 90) returns int
language plpgsql security definer set search_path = public as $$
declare c record; n int := 0; t text; left_over text[]; blocked text[];
begin
  if p_retention_days < 30 then raise exception 'retention must be at least 30 days'; end if;
  perform set_config('app.purging', 'on', true);   -- lets append-only ledgers be deleted by this routine only
  for c in select id, name from companies where status = 'closing' and closing_at < now() - make_interval(days => p_retention_days) loop
    insert into retained_invoices select i.*, c.name, now() from platform_invoices i where i.company_id = c.id;
    select array_agg(k.relname::text order by k.oid desc) into left_over from pg_class k join pg_namespace s on s.oid = k.relnamespace join pg_attribute a on a.attrelid = k.oid and a.attname = 'company_id' and not a.attisdropped
     where s.nspname = 'public' and k.relkind = 'r' and k.relname not in ('audit_log', 'retained_invoices');   -- the audit log and our own invoices are deliberately kept
    while cardinality(left_over) > 0 loop
      blocked := '{}';
      foreach t in array left_over loop
        begin execute format('delete from public.%I where company_id = $1', t) using c.id;
        exception when foreign_key_violation then blocked := blocked || t; end;
      end loop;
      if cardinality(blocked) = cardinality(left_over) then raise exception 'company % could not be purged: % still refer to each other', c.id, blocked; end if;
      left_over := blocked;
    end loop;
    insert into audit_log(company_id, actor, table_name, op, row_id, changed_fields) values (c.id, null, 'companies', 'PURGE', c.id::text, '{retention}');
    delete from companies where id = c.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function app.purge_closed_companies(int) from public, authenticated;
