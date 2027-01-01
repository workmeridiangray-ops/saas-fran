"use server";
import { asService } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { randomToken } from "@/lib/auth/password";
import { discover, samlProvider, SsoError, txtRecords } from "@/lib/auth/sso";

/** Only someone with full access may decide how the company signs in. */
async function owner() { const ctx = await requireCtx(); if (!ctx.has("configure", "users")) fail("Only a company owner can change single sign-on."); return ctx; }
const go = (msg: string, fn: () => Promise<void>) => run("/people/sso", "/people/sso", msg, fn);
const audit = (db: { q: (s: string, p: unknown[]) => Promise<unknown> }, company: string, actor: string, op: string) => db.q("insert into audit_log(company_id, actor, table_name, op) values ($1,$2,'sso',$3)", [company, actor, op]);

export async function saveConnection(f: FormData) {
  return go("Connection saved. Verify a domain next.", async () => {
    const ctx = await owner(); const issuer = str(f, "issuer"), id = str(f, "client_id"), secret = str(f, "client_secret");
    if (!issuer || !id) fail("Enter the issuer address and client ID from your identity provider.");
    try { await discover(issuer); } catch (e) { fail(e instanceof SsoError ? e.message : `We couldn't read that provider's configuration: ${(e as Error).message}.`); }
    await asService(async (db) => {
      const cur = await db.one<{ id: string; issuer: string; protocol: string }>("select id, issuer, protocol from identity.sso_connections where company_id = $1", [ctx.companyId]);
      if (!cur && !secret) fail("Enter the client secret.");
      const other = !!cur && (cur.issuer !== issuer || cur.protocol !== "oidc");
      if (other && !secret) fail("Changing the issuer needs the new client secret too.");
      if (!cur) await db.q("insert into identity.sso_connections(company_id, issuer, client_id, client_secret) values ($1,$2,$3,$4)", [ctx.companyId, issuer, id, secret]);
      else {
        if (other) await forget(db, cur.id);
        await db.q("update identity.sso_connections set protocol = 'oidc', saml_sso_url = null, saml_certs = null, issuer = $2, client_id = $3, client_secret = coalesce(nullif($4,''), client_secret), updated_at = now() where id = $1", [cur.id, issuer, id, secret]);
      }
      await audit(db, ctx.companyId, ctx.user.id, "connection saved");
    });
  });
}
/** Names only mean something to the provider that issued them, and a sign-in under way belongs to the old one. */
const forget = async (db: { q: (s: string, p: unknown[]) => Promise<unknown> }, id: string) => { await db.q("delete from identity.sso_identities where connection_id = $1", [id]); await db.q("delete from identity.sso_logins where connection_id = $1", [id]); };
export async function saveSaml(f: FormData) {
  return go("Connection saved. Verify a domain next.", async () => {
    const ctx = await owner(), source = str(f, "metadata_url") || str(f, "metadata"); if (!source) fail("Paste your provider's metadata, or give the address it's published at.");
    let p!: Awaited<ReturnType<typeof samlProvider>>; try { p = await samlProvider(source); } catch (e) { fail((e as Error).message); }
    await asService(async (db) => {
      const cur = await db.one<{ id: string; issuer: string; protocol: string }>("select id, issuer, protocol from identity.sso_connections where company_id = $1", [ctx.companyId]);
      if (!cur) await db.q("insert into identity.sso_connections(company_id, protocol, issuer, saml_sso_url, saml_certs) values ($1,'saml',$2,$3,$4)", [ctx.companyId, p.entityId, p.ssoUrl, p.certs]);
      else {
        if (cur.issuer !== p.entityId || cur.protocol !== "saml") await forget(db, cur.id);
        await db.q("update identity.sso_connections set protocol = 'saml', client_id = null, client_secret = null, issuer = $2, saml_sso_url = $3, saml_certs = $4, updated_at = now() where id = $1", [cur.id, p.entityId, p.ssoUrl, p.certs]);
      }
      await audit(db, ctx.companyId, ctx.user.id, "SAML connection saved");
    });
  });
}
const conn = async (db: { one: <T extends Record<string, any>>(s: string, p: unknown[]) => Promise<T | null> }, company: string) => { const c = await db.one<{ id: string }>("select id from identity.sso_connections where company_id = $1", [company]); if (!c) fail("Save the connection first."); return c!.id; };

export async function addDomain(f: FormData) {
  return go("Domain added. Add the DNS record shown, then check it.", async () => {
    const ctx = await owner(); const domain = str(f, "domain").toLowerCase().replace(/^@/, "");
    if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain)) fail("Enter a domain such as example.com.");
    await asService(async (db) => { await db.q("insert into identity.sso_domains(connection_id, domain, token) values ($1,$2,$3)", [await conn(db, ctx.companyId), domain, `nm-verify=${randomToken().slice(0, 32)}`]); });
  });
}
export async function verifyDomain(f: FormData) {
  return go("Domain verified.", async () => {
    const ctx = await owner(); const id = uuid(f, "id");
    const d = await asService((db) => db.one<{ domain: string; token: string }>("select d.domain, d.token from identity.sso_domains d join identity.sso_connections c on c.id = d.connection_id where d.id = $1 and c.company_id = $2", [id, ctx.companyId]));
    if (!d) fail("That domain wasn't found.");
    if (!(await txtRecords(d!.domain)).includes(d!.token)) fail(`We didn't find the record on ${d!.domain} yet. DNS changes can take up to an hour.`);
    try { await asService(async (db) => { await db.q("update identity.sso_domains set verified_at = now() where id = $1", [id]); await audit(db, ctx.companyId, ctx.user.id, `domain verified: ${d!.domain}`); }); }
    catch (e) { if ((e as { code?: string }).code === "23505") fail("Another company on this platform already verified that domain. Contact support."); throw e; }
  });
}
export async function removeDomain(f: FormData) {
  return go("Domain removed.", async () => { const ctx = await owner(); await asService((db) => db.q("delete from identity.sso_domains d using identity.sso_connections c where c.id = d.connection_id and d.id = $1 and c.company_id = $2", [uuid(f, "id"), ctx.companyId])); });
}
export async function savePolicy(f: FormData) {
  return go("Sign-in policy saved.", async () => {
    const ctx = await owner(); const mode = str(f, "mode"), role = str(f, "default_role_id") || null;
    if (!["off", "optional", "required"].includes(mode)) fail("Choose a policy.");
    await asService(async (db) => {
      const id = await conn(db, ctx.companyId);
      if (mode !== "off" && !(await db.one("select 1 from identity.sso_domains where connection_id = $1 and verified_at is not null", [id]))) fail("Verify at least one domain before turning single sign-on on.");
      if (role) { const r = await db.one<{ grants: { resource: string; actions: string | string[] }[] }>("select grants from roles where id = $1 and company_id = $2", [role, ctx.companyId]); if (!r) fail("Unknown role."); if (r!.grants.some((g) => g.resource === "*")) fail("New people can't be given full access automatically. Choose a narrower role."); }
      await db.q("update identity.sso_connections set enabled = $2, enforced = $3, default_role_id = $4, updated_at = now() where id = $1", [id, mode !== "off", mode === "required", role]);
      await audit(db, ctx.companyId, ctx.user.id, `policy: ${mode}`);
    });
  });
}
export async function removeConnection() {
  return go("Single sign-on removed. Everyone signs in with a password; people who never set one can use Forgot password.", async () => {
    const ctx = await owner(); await asService(async (db) => { await db.q("delete from identity.sso_connections where company_id = $1", [ctx.companyId]); await audit(db, ctx.companyId, ctx.user.id, "connection removed"); });
  });
}
