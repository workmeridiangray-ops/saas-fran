import Link from "next/link";
import { asService, asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { callbackUrl } from "@/lib/auth/sso";
import { addDomain, removeConnection, removeDomain, saveConnection, savePolicy, verifyDomain } from "./actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, Status } from "@/components/ui";

export const metadata = { title: "Single sign-on" };
export default async function SsoSettings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await requireCtx(); const denied = guard(ctx, "users", { action: "configure", what: "single sign-on" }); if (denied) return denied;
  const { ok, err } = await searchParams;
  const c = await asService((db) => db.one<{ id: string; issuer: string; client_id: string; enabled: boolean; enforced: boolean; default_role_id: string | null }>("select id, issuer, client_id, enabled, enforced, default_role_id from identity.sso_connections where company_id = $1", [ctx.companyId]));
  const domains = c ? await asService((db) => db.q<{ id: string; domain: string; token: string; verified_at: string | null }>("select id, domain, token, verified_at from identity.sso_domains where connection_id = $1 order by domain", [c.id])) : [];
  const roles = await asUser(ctx.user.id, (db) => db.q<{ id: string; name: string }>(`select id, name from roles where company_id = $1 and not grants @> '[{"resource":"*"}]' and name not like 'Portal:%' order by name`, [ctx.companyId]));
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-1 text-sm text-muted"><Link href="/people" className="text-brand underline">People & access</Link> / Single sign-on</nav>
      <PageHeader title="Single sign-on" description="Let people sign in with your company's identity provider: Okta, Microsoft Entra ID, Google Workspace or any other that supports OpenID Connect." />
      <Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-2">
        <FormCard title="1. Connect your provider">
          <p className="text-sm">In your provider, create a web application with this redirect address:</p>
          <p className="break-all rounded-md bg-sunken p-1.5 font-mono text-xs">{callbackUrl()}</p>
          <form action={saveConnection} className="space-y-2">
            <Field label="Issuer address" name="issuer" type="url" defaultValue={c?.issuer} required hint="For example https://your-company.okta.com or https://accounts.google.com." />
            <Field label="Client ID" name="client_id" defaultValue={c?.client_id} required autoComplete="off" />
            <Field label="Client secret" name="client_secret" type="password" autoComplete="off" required={!c} hint={c ? "Saved and never shown. Leave empty to keep it." : "Stored where signed-in sessions can't read it."} />
            <SubmitButton pending="Checking…">{c ? "Save connection" : "Connect"}</SubmitButton>
          </form>
        </FormCard>
        {c && (
          <Panel title="2. Prove your domains">
            <p className="text-sm text-muted">Your provider can only sign in people whose email is at a domain you control.</p>
            <ul className="my-2 divide-y divide-line">{domains.map((d) => (
              <li key={d.id} className="space-y-1 py-2 text-sm"><div className="flex items-center justify-between gap-2"><span className="font-medium">{d.domain}</span><Status tone={d.verified_at ? "ok" : "warn"}>{d.verified_at ? "Verified" : "Not verified"}</Status></div>
                {!d.verified_at && <p>Add a TXT record on <span className="font-medium">{d.domain}</span> with this value: <code className="break-all rounded bg-sunken px-1 font-mono text-xs">{d.token}</code></p>}
                <div className="flex gap-1">{!d.verified_at && <form action={verifyDomain}><input type="hidden" name="id" value={d.id} /><SubmitButton variant="secondary" pending="Checking…">Check record</SubmitButton></form>}<form action={removeDomain}><input type="hidden" name="id" value={d.id} /><SubmitButton variant="secondary" pending="…">Remove</SubmitButton></form></div></li>))}</ul>
            <form action={addDomain} className="flex items-end gap-1"><Field label="Domain" name="domain" placeholder="example.com" required /><SubmitButton variant="secondary" pending="…">Add domain</SubmitButton></form>
          </Panel>)}
        {c && (
          <FormCard title="3. Choose the policy">
            <form action={savePolicy} className="space-y-2">
              <Select label="Single sign-on is" name="mode" defaultValue={c.enforced ? "required" : c.enabled ? "optional" : "off"} options={[{ value: "off", label: "Off" }, { value: "optional", label: "Allowed alongside passwords" }, { value: "required", label: "Required at your domains" }]} hint="When required, company owners can still use a password, so a provider outage can't lock everyone out." />
              <Select label="When someone new signs in" name="default_role_id" defaultValue={c.default_role_id ?? ""} placeholder="Refuse unless they were invited" options={roles.map((r) => ({ value: r.id, label: `Add them as ${r.name}` }))} />
              <SubmitButton>Save policy</SubmitButton>
            </form>
            <p className="text-xs text-muted">Two-factor authentication set up in this app is still asked for after single sign-on.</p>
          </FormCard>)}
        {c && <FormCard title="Remove"><p className="text-sm text-muted">Deletes the connection and its domains. Nobody's account or history is removed.</p><form action={removeConnection}><SubmitButton variant="danger" pending="Removing…">Remove single sign-on</SubmitButton></form></FormCard>}
      </div>
    </>
  );
}
