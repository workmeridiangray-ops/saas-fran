import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asService, asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { callbackUrl, samlAcsUrl, samlEntityId } from "@/lib/auth/sso";
import { readCert } from "@/lib/auth/saml";
import { fmtDate } from "@/lib/format";
import { addDomain, removeConnection, removeDomain, saveConnection, savePolicy, saveSaml, verifyDomain } from "./actions";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, Status } from "@/components/ui";

export const generateMetadata = pageTitle("Single sign-on");
export default async function SsoSettings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; with?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "users", { action: "configure", what: tr("single sign-on") }); if (denied) return denied;
  const { ok, err, with: w } = await searchParams;
  const c = await asService((db) => db.one<{ id: string; protocol: string; issuer: string; client_id: string | null; saml_sso_url: string | null; saml_certs: string[] | null; enabled: boolean; enforced: boolean; default_role_id: string | null }>("select id, protocol, issuer, client_id, saml_sso_url, saml_certs, enabled, enforced, default_role_id from identity.sso_connections where company_id = $1", [ctx.companyId]));
  const domains = c ? await asService((db) => db.q<{ id: string; domain: string; token: string; verified_at: string | null }>("select id, domain, token, verified_at from identity.sso_domains where connection_id = $1 order by domain", [c.id])) : [];
  const roles = await asUser(ctx.user.id, (db) => db.q<{ id: string; name: string }>(`select id, name from roles where company_id = $1 and not grants @> '[{"resource":"*"}]' and name not like 'Portal:%' order by name`, [ctx.companyId]));
  const saml = (w ?? c?.protocol) === "saml", oidc = c?.protocol === "oidc" ? c : null, on = c?.protocol === "saml" ? c : null, ends = on?.saml_certs?.map((x) => readCert(x).validTo).sort((a, b) => a.getTime() - b.getTime()).at(-1);
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/people" className="text-brand underline">{tr("People & access")}</Link> / {tr("Single sign-on")}</nav>
      <PageHeader title={tr("Single sign-on")} description={tr("Let people sign in with your company's identity provider: Okta, Microsoft Entra ID, Google Workspace or any other that supports OpenID Connect or SAML 2.0.")} />
      <Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-2">
        <FormCard title={tr("1. Connect your provider")}>
          <nav aria-label={tr("Kind of connection")} className="flex gap-1">{([["oidc", "OpenID Connect"], ["saml", "SAML 2.0"]] as const).map(([k, l]) => <Link key={k} href={`/people/sso?with=${k}`} aria-current={saml === (k === "saml") ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm font-medium ${saml === (k === "saml") ? "border-brand bg-brand-soft text-brand" : "border-line-strong hover:bg-sunken"}`}>{l}</Link>)}</nav>
          {c && saml !== (c.protocol === "saml") && <p className="text-sm text-muted">{tr("You're connected with {0}. Saving here replaces that connection; your domains and policy stay.", c.protocol === "saml" ? "SAML 2.0" : "OpenID Connect")}</p>}
          {saml ? <>
          <p className="text-sm">{tr("In your provider, create a SAML application with these addresses, or give it our metadata file. Send the person's email as the name ID.")}</p>
          <dl className="space-y-1 text-sm"><div><dt className="text-xs text-muted">{tr("Entity ID (audience)")}</dt><dd className="break-all rounded-md bg-sunken p-1.5 font-mono text-xs">{samlEntityId()}</dd></div><div><dt className="text-xs text-muted">{tr("Reply address (ACS)")}</dt><dd className="break-all rounded-md bg-sunken p-1.5 font-mono text-xs">{samlAcsUrl()}</dd></div></dl>
          <a href="/api/auth/saml/metadata" className="inline-flex min-h-touch items-center text-sm font-medium text-brand underline">{tr("Download our metadata")}</a>
          {on && <dl className="space-y-1 border-t border-line pt-2 text-sm"><div><dt className="text-xs text-muted">{tr("Connected to")}</dt><dd className="break-all">{on.issuer}</dd></div>{ends && <div><dt className="text-xs text-muted">{tr("Signing certificate")}</dt><dd>{ends < new Date() ? tr("Expired on {0}. Save your provider's new metadata if sign-in stops working.", fmtDate(ends.toISOString().slice(0, 10))) : tr("Valid until {0}. Save your provider's new metadata before then.", fmtDate(ends.toISOString().slice(0, 10)))}</dd></div>}</dl>}
          <form action={saveSaml} className="space-y-2">
            <Field label={tr("Metadata address")} name="metadata_url" type="url" hint={tr("Where your provider publishes its metadata. Leave empty to paste it instead.")} />
            <TextArea label={tr("Or paste the metadata")} name="metadata" rows={4} spellCheck={false} className="font-mono text-xs" />
            <SubmitButton pending={tr("Checking…")}>{on ? tr("Save connection") : tr("Connect")}</SubmitButton>
            <p className="text-xs text-muted">{tr("Answers must be signed with SHA-256. Encrypted answers and signed requests aren't supported.")}</p>
          </form></> : <>
          <p className="text-sm">{tr("In your provider, create a web application with this redirect address:")}</p>
          <p className="break-all rounded-md bg-sunken p-1.5 font-mono text-xs">{callbackUrl()}</p>
          <form action={saveConnection} className="space-y-2">
            <Field label={tr("Issuer address")} name="issuer" type="url" defaultValue={oidc?.issuer} required hint={tr("For example https://your-company.okta.com or https://accounts.google.com.")} />
            <Field label={tr("Client ID")} name="client_id" defaultValue={oidc?.client_id ?? undefined} required autoComplete="off" />
            <Field label={tr("Client secret")} name="client_secret" type="password" autoComplete="off" required={!oidc} hint={oidc ? tr("Saved and never shown. Leave empty to keep it.") : tr("Stored where signed-in sessions can't read it.")} />
            <SubmitButton pending={tr("Checking…")}>{oidc ? tr("Save connection") : tr("Connect")}</SubmitButton>
          </form></>}
        </FormCard>
        {c && (
          <Panel title={tr("2. Prove your domains")}>
            <p className="text-sm text-muted">{tr("Your provider can only sign in people whose email is at a domain you control.")}</p>
            <ul className="my-2 divide-y divide-line">{domains.map((d) => (
              <li key={d.id} className="space-y-1 py-2 text-sm"><div className="flex items-center justify-between gap-2"><span className="font-medium">{d.domain}</span><Status tone={d.verified_at ? "ok" : "warn"}>{d.verified_at ? tr("Verified") : tr("Not verified")}</Status></div>
                {!d.verified_at && <p>{tr("Add a TXT record on")} <span className="font-medium">{d.domain}</span> {tr("with this value:")} <code className="break-all rounded bg-sunken px-1 font-mono text-xs">{d.token}</code></p>}
                <div className="flex gap-1">{!d.verified_at && <form action={verifyDomain}><input type="hidden" name="id" value={d.id} /><SubmitButton variant="secondary" pending={tr("Checking…")}>{tr("Check record")}</SubmitButton></form>}<form action={removeDomain}><input type="hidden" name="id" value={d.id} /><SubmitButton variant="secondary" pending="…">{tr("Remove")}</SubmitButton></form></div></li>))}</ul>
            <form action={addDomain} className="flex items-end gap-1"><Field label={tr("Domain")} name="domain" placeholder={tr("example.com")} required /><SubmitButton variant="secondary" pending="…">{tr("Add domain")}</SubmitButton></form>
          </Panel>)}
        {c && (
          <FormCard title={tr("3. Choose the policy")}>
            <form action={savePolicy} className="space-y-2">
              <Select label={tr("Single sign-on is")} name="mode" defaultValue={c.enforced ? "required" : c.enabled ? "optional" : "off"} options={[{ value: "off", label: tr("Off") }, { value: "optional", label: tr("Allowed alongside passwords") }, { value: "required", label: tr("Required at your domains") }]} hint={tr("When required, company owners can still use a password, so a provider outage can't lock everyone out.")} />
              <Select label={tr("When someone new signs in")} name="default_role_id" defaultValue={c.default_role_id ?? ""} placeholder={tr("Refuse unless they were invited")} options={roles.map((r) => ({ value: r.id, label: tr("Add them as {0}", tr(r.name)) }))} />
              <SubmitButton>{tr("Save policy")}</SubmitButton>
            </form>
            <p className="text-xs text-muted">{tr("Two-factor authentication set up in this app is still asked for after single sign-on.")}</p>
          </FormCard>)}
        {c && <FormCard title={tr("Remove")}><p className="text-sm text-muted">{tr("Deletes the connection and its domains. Nobody's account or history is removed.")}</p><form action={removeConnection}><SubmitButton variant="danger" pending={tr("Removing…")}>{tr("Remove single sign-on")}</SubmitButton></form></FormCard>}
      </div>
    </>
  );
}
