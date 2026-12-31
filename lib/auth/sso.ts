import { Resolver } from "node:dns/promises";
import { asService } from "@/lib/db";
import { env } from "@/lib/env";
import { assertPublicHost } from "@/lib/integrations/security";
import { hashPassword, randomToken, sha256 } from "./password";
import { claimedEmail, pkceChallenge, randomValue, verifyIdToken, type Discovery, type Jwk } from "./oidc";

export const callbackUrl = () => `${env().APP_URL}/api/auth/sso/callback`;
export const domainOf = (email: string) => email.trim().toLowerCase().split("@")[1] ?? "";
/** A sign-in problem whose message is safe to show. */
export class SsoError extends Error {}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  await assertPublicHost(url);
  const r = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(10_000) });
  const text = await r.text(); if (!r.ok || text.length > 1_000_000) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return JSON.parse(text) as T;
}
export async function discover(issuer: string): Promise<Discovery> {
  const d = await getJson<Discovery>(`${issuer.replace(/\/$/, "")}/.well-known/openid-configuration`);
  if (d.issuer !== issuer) throw new SsoError(`The provider calls itself ${d.issuer}. Use exactly that as the issuer address.`);
  for (const u of [d.authorization_endpoint, d.token_endpoint, d.jwks_uri]) { if (!u) throw new SsoError("The provider's configuration is incomplete."); await assertPublicHost(u); }
  return d;
}

/** Proof of control: a TXT record on the domain holding our token. */
export async function txtRecords(domain: string): Promise<string[]> {
  const r = new Resolver({ timeout: 4000, tries: 2 }); if (process.env.DNS_SERVER) r.setServers([process.env.DNS_SERVER]);
  try { return (await r.resolveTxt(domain)).map((x) => x.join("")); } catch { return []; }
}

export async function beginLogin(email: string, next: string): Promise<{ url: string; state: string } | null> {
  const c = await asService((db) => db.one<{ id: string; issuer: string; client_id: string }>(
    "select c.id, c.issuer, c.client_id from identity.sso_domains d join identity.sso_connections c on c.id = d.connection_id join companies co on co.id = c.company_id and co.status <> 'closed' where c.enabled and d.verified_at is not null and d.domain = $1", [domainOf(email)]));
  if (!c) return null;
  const d = await discover(c.issuer); const state = randomValue(), nonce = randomValue(), verifier = randomValue();
  await asService(async (db) => { await db.q("delete from identity.sso_logins where expires_at < now()"); await db.q("insert into identity.sso_logins(state_hash, connection_id, nonce, verifier, next) values ($1,$2,$3,$4,$5)", [sha256(state), c.id, nonce, verifier, next]); });
  const u = new URL(d.authorization_endpoint);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: c.client_id, redirect_uri: callbackUrl(), scope: "openid email profile", state, nonce, code_challenge: pkceChallenge(verifier), code_challenge_method: "S256", login_hint: email })) u.searchParams.set(k, v);
  return { url: u.toString(), state };
}

export async function finishLogin(state: string, code: string): Promise<{ userId: string; companyId: string | null; needs2fa: boolean; next: string }> {
  const l = await asService((db) => db.one<{ connection_id: string; nonce: string; verifier: string; next: string; company_id: string; issuer: string; client_id: string; client_secret: string; default_role_id: string | null }>(
    `with used as (delete from identity.sso_logins where state_hash = $1 and expires_at > now() returning *)
     select u.connection_id, u.nonce, u.verifier, u.next, c.company_id, c.issuer, c.client_id, c.client_secret, c.default_role_id from used u join identity.sso_connections c on c.id = u.connection_id and c.enabled`, [sha256(state)]));
  if (!l) throw new SsoError("That sign-in took too long or was already used. Start again.");
  const d = await discover(l.issuer);
  const basic = !d.token_endpoint_auth_methods_supported || d.token_endpoint_auth_methods_supported.includes("client_secret_basic");
  const form = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: callbackUrl(), code_verifier: l.verifier });
  const headers: Record<string, string> = { Accept: "application/json" };
  if (basic) headers.Authorization = `Basic ${Buffer.from(`${encodeURIComponent(l.client_id)}:${encodeURIComponent(l.client_secret)}`).toString("base64")}`;
  else { form.set("client_id", l.client_id); form.set("client_secret", l.client_secret); }
  const tok = await getJson<{ id_token?: string }>(d.token_endpoint, { method: "POST", body: form, headers });
  if (!tok.id_token) throw new Error("the provider returned no ID token");
  const claims = verifyIdToken(tok.id_token, (await getJson<{ keys: Jwk[] }>(d.jwks_uri)).keys, { issuer: l.issuer, clientId: l.client_id, nonce: l.nonce });
  const email = claimedEmail(claims); if (!email) throw new SsoError("Your identity provider didn't confirm an email address for you. Ask your administrator to share it with this app.");
  const unusable = await hashPassword(randomToken());

  const out = await asService(async (db) => {
    // The provider only speaks for domains this company proved it controls.
    if (!(await db.one("select 1 from identity.sso_domains where connection_id = $1 and domain = $2 and verified_at is not null", [l.connection_id, domainOf(email)]))) return { error: `Addresses at ${domainOf(email)} can't sign in this way.` };
    const linked = await db.one<{ user_id: string }>("update identity.sso_identities set last_login_at = now() where connection_id = $1 and subject = $2 returning user_id", [l.connection_id, claims.sub]);
    let u = await db.one<{ id: string; status: string; totp_enabled: boolean; email: string }>(linked ? "select id, status, totp_enabled, email from identity.users where id = $1" : "select id, status, totp_enabled, email from identity.users where email = $1", [linked ? linked.user_id : email]);
    if (u && u.status !== "active") return { error: "This account is suspended. Contact your administrator." };
    const member = u && await db.one<{ status: string }>("select status from memberships where company_id = $1 and user_id = $2", [l.company_id, u.id]);
    if (member?.status === "suspended") return { error: "Your access to this company is suspended. Contact your administrator." };
    const invited = !member && await db.one("select 1 from invitations where company_id = $1 and email = $2 and status = 'pending' and expires_at > now()", [l.company_id, email]);
    if (!member && !invited && !l.default_role_id) return { error: "You're not a member of this company yet. Ask your administrator to invite you." };
    if (!u) {
      u = (await db.one<{ id: string; status: string; totp_enabled: boolean; email: string }>("insert into identity.users(email, password_hash, display_name, email_verified_at) values ($1,$2,$3, now()) returning id, status, totp_enabled, email", [email, unusable, (claims.name ?? email.split("@")[0]!).slice(0, 120)]))!;
      await db.q("insert into profiles(id, display_name, email) values ($1,$2,$3)", [u.id, (claims.name ?? email.split("@")[0]!).slice(0, 120), email]);
    } else await db.q("update identity.users set email_verified_at = coalesce(email_verified_at, now()) where id = $1", [u.id]);
    if (!linked) await db.q("insert into identity.sso_identities(connection_id, subject, user_id) values ($1,$2,$3)", [l.connection_id, claims.sub, u.id]);
    if (!member && !invited && l.default_role_id) {   // an invitation decides the role when there is one; the emailed link still has to be accepted
      const m = (await db.one<{ id: string }>("insert into memberships(company_id, user_id, status) values ($1,$2,'active') returning id", [l.company_id, u.id]))!;
      await db.q("insert into membership_roles(membership_id, role_id, company_id) values ($1,$2,$3)", [m.id, l.default_role_id, l.company_id]);
    }
    return { userId: u.id, companyId: member || !invited ? l.company_id : null, needs2fa: u.totp_enabled };
  });
  if ("error" in out) throw new SsoError(out.error!);
  return { ...out, next: l.next };
}
