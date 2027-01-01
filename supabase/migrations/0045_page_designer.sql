-- The page designer: a company lays out its own record screens, and builds pages of its own from blocks on a 12-column grid.
-- The app checks each block; here we make sure that only a sensible list of blocks can be stored at all.
create function app.blocks_ok(b jsonb) returns boolean language sql immutable as $$
  select jsonb_typeof(b) = 'array' and jsonb_array_length(b) <= 60 and length(b::text) <= 200000
     and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(b) = 'array' then b else '[]' end) e where jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'kind') is distinct from 'string') $$;
alter table record_types add column layout jsonb check (layout is null or app.blocks_ok(layout));     -- null: the standard layout

create table company_pages (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references companies(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z][a-z0-9-]{1,39}$'), title text not null check (length(trim(title)) between 2 and 80),
  role_ids uuid[] not null default '{}' check (cardinality(role_ids) <= 30),          -- empty: everyone who works here
  in_menu boolean not null default true, position int not null default 0 check (position between 0 and 999),
  draft jsonb not null default '[]' check (app.blocks_ok(draft)), live jsonb check (app.blocks_ok(live)),   -- null: not published
  published_at timestamptz, published_by uuid, created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  unique (company_id, slug), unique (id, company_id)
);
select app.secure('company_pages', 'studio');
create policy company_pages_del on company_pages for delete using (app.has_perm(company_id, 'studio', 'configure'));
grant select, insert, update, delete on company_pages to authenticated;

/** Is this page meant for the signed-in person? Outside people (suppliers, contractors, auditors) never see them. */
create function app.page_for_me(p_company uuid, p_roles uuid[]) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.company_id = p_company and m.user_id = auth.uid() and m.status = 'active' and m.external_kind is null
                   and (p_roles = '{}' or exists (select 1 from membership_roles r where r.membership_id = m.id and r.role_id = any (p_roles)))) $$;
revoke all on function app.page_for_me(uuid, uuid[]) from public; grant execute on function app.page_for_me(uuid, uuid[]) to authenticated;
create policy company_pages_readers on company_pages for select using (live is not null and app.page_for_me(company_id, role_ids));

create function app.guard_company_page() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if tg_op = 'UPDATE' and (new.company_id <> old.company_id or new.slug <> old.slug or new.created_by <> old.created_by) then raise exception 'that can''t be changed'; end if;
  if tg_op = 'INSERT' and (select count(*) from company_pages where company_id = new.company_id) >= 100 then raise exception 'a company can have 100 pages at most'; end if;
  if exists (select 1 from unnest(new.role_ids) x where not exists (select 1 from roles where id = x and company_id = new.company_id)) then raise exception 'choose roles from this company'; end if;
  if tg_op = 'INSERT' then new.published_at := null; new.published_by := null; end if;
  if new.live is distinct from (case when tg_op = 'UPDATE' then old.live end) then new.published_at := case when new.live is null then null else now() end; new.published_by := case when new.live is null then null else auth.uid() end; end if;
  return new; end $$;
create trigger guard_company_page before insert or update on company_pages for each row execute function app.guard_company_page();
-- Saving a draft isn't history; publishing, renaming and changing who sees it are.
create trigger audit_company_pages after insert or delete or update of title, role_ids, in_menu, live on company_pages for each row execute function app.audit();

-- Pictures for a page are ordinary attachments, seen by whoever may see the page and added only by whoever may design it.
create or replace function app.attachable() returns text[] language sql immutable as $$ select array['tasks','approval_requests','findings','corrective_actions','tickets','goods_receipts','requisitions','projects','project_items','applicants','agreements','supplier_invoices','quotes','quote_requests','campaigns','campaign_branches','jobs','assets','staff_private','branches','documents','company_pages'] $$;
create function app.guard_page_picture() returns trigger language plpgsql security definer set search_path = public as $$ begin
  if not app.has_perm(new.company_id, 'studio', 'configure') then raise exception 'you don''t have permission to change the configuration' using errcode = '42501'; end if;
  if new.content_type not in ('image/png', 'image/jpeg', 'image/webp', 'image/gif') then raise exception 'choose a picture: PNG, JPEG, WebP or GIF'; end if; return new; end $$;
create trigger guard_page_picture before insert on attachments for each row when (new.subject_table = 'company_pages') execute function app.guard_page_picture();
create function app.drop_page_pictures() returns trigger language plpgsql security definer set search_path = public as $$ begin delete from attachments where subject_table = 'company_pages' and subject_id = old.id and company_id = old.company_id; return null; end $$;
create trigger drop_page_pictures after delete on company_pages for each row execute function app.drop_page_pictures();
