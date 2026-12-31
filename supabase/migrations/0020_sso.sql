-- Single sign-on with OpenID Connect. Lives in the identity schema: the client secret is never visible to signed-in sessions.
create table identity.sso_connections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies(id) on delete cascade,
  issuer text not null, client_id text not null, client_secret text not null,
  default_role_id uuid,                              -- null: only invited people can come in
  enforced boolean not null default false, enabled boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (not enforced or enabled),
  foreign key (default_role_id, company_id) references public.roles(id, company_id)
);
-- A company may only vouch for addresses in a domain it has proved it controls. A verified domain belongs to one company.
create table identity.sso_domains (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references identity.sso_connections(id) on delete cascade,
  domain text not null check (domain = lower(domain) and domain ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'),
  token text not null, verified_at timestamptz, unique (connection_id, domain)
);
create unique index sso_domains_verified on identity.sso_domains(domain) where verified_at is not null;
create table identity.sso_identities (
  connection_id uuid not null references identity.sso_connections(id) on delete cascade,
  subject text not null, user_id uuid not null references identity.users(id) on delete cascade,
  created_at timestamptz not null default now(), last_login_at timestamptz not null default now(), primary key (connection_id, subject)
);
-- One row per sign-in attempt in flight; deleted when used.
create table identity.sso_logins (
  state_hash text primary key, connection_id uuid not null references identity.sso_connections(id) on delete cascade,
  nonce text not null, verifier text not null, next text not null default '/', expires_at timestamptz not null default now() + interval '10 minutes'
);
revoke all on all tables in schema identity from public, anon, authenticated;

-- Must this address use SSO? Company owners keep password sign-in, so a broken identity provider can't lock everyone out.
create or replace function identity.sso_required(p_email text) returns boolean language sql stable as $$
  select exists (
    select 1 from identity.sso_domains d join identity.sso_connections c on c.id = d.connection_id and c.enabled and c.enforced
     where d.verified_at is not null and d.domain = lower(split_part(p_email, '@', 2))
       and not exists (select 1 from identity.users u join public.memberships m on m.user_id = u.id and m.company_id = c.company_id and m.status = 'active'
                        join public.membership_roles mr on mr.membership_id = m.id join public.roles r on r.id = mr.role_id
                       where u.email = p_email::citext and r.grants @> '[{"resource":"*","actions":"*"}]'))
$$;
