-- Single sign-on with SAML 2.0 as well as OpenID Connect. Domains, policy and who may come in are the same for both.
alter table identity.sso_connections
  add column protocol text not null default 'oidc' check (protocol in ('oidc', 'saml')),
  add column saml_sso_url text, add column saml_certs text[],
  alter column client_id drop not null, alter column client_secret drop not null,
  add constraint sso_connections_complete check (case protocol when 'oidc' then client_id is not null and client_secret is not null else saml_sso_url is not null and coalesce(array_length(saml_certs, 1), 0) between 1 and 5 end);
-- SAML answers arrive as a form posted from the provider's site, where the browser doesn't send our cookie. What was proved
-- waits here until the same browser comes back with both the cookie it started with and the ticket it was just given.
alter table identity.sso_logins add column claims jsonb, add column ticket_hash text, add check ((claims is null) = (ticket_hash is null));
revoke all on all tables in schema identity from public, anon, authenticated;
