import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { addAsset, addLicence, renewLicence, setAssetStatus } from "./actions";
import { branchOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, StateMessage, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Assets & licences");
const dayDiff = (d: string) => Math.ceil((new Date(d).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);

export default async function Assets({ searchParams }: { searchParams: Promise<{ tab?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "assets", { module: "assets", what: tr("assets") }); if (denied) return denied;
  const { tab = "assets", ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({
    branches: await branchOptions(db, ctx.companyId),
    assets: await db.q<{ id: string; name: string; serial: string | null; status: string; warranty_until: string | null; cost_minor: string | null; branch: string; jobs: number; late: boolean }>("select a.id, a.name, a.serial, a.status, a.warranty_until, a.cost_minor, b.name branch, (select count(*)::int from asset_jobs j where j.asset_id = a.id and j.status in ('open', 'in_progress')) jobs, exists (select 1 from asset_plans p where p.asset_id = a.id and p.active and p.next_due < (now() at time zone b.timezone)::date) late from assets a join branches b on b.id = a.branch_id where a.company_id = $1 order by (a.status = 'disposed'), a.name", [ctx.companyId]),
    licences: await db.q<{ id: string; name: string; expires_on: string; branch: string | null }>("select l.id, l.name, l.expires_on, b.name branch from licences l left join branches b on b.id = l.branch_id where l.company_id = $1 order by l.expires_on", [ctx.companyId]),
  }));
  const canAdd = ctx.has("create", "assets"); const tabLink = (k: string, l: string) => <Link key={k} href={`/assets?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${tab === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  const branchOpts = d.branches.map((b) => ({ value: b.id, label: b.name }));
  return (
    <>
      <PageHeader title={tr("Assets & licences")} description={tr("Equipment per branch, and the licences and permits that must be renewed.")} /><Flash ok={ok} err={err} />
      <div className="mb-2 flex gap-1">{tabLink("assets", tr("Assets"))}{tabLink("licences", tr("Licences & permits"))}</div>
      {tab === "assets" ? (<div className="space-y-3">
        {d.assets.length === 0 ? <StateMessage title={tr("No assets yet")}>{tr("Record equipment with its serial number, location and warranty.")}</StateMessage> : (
          <TableWrap label={tr("Assets")}><thead><tr><Th>{tr("Asset")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Serial")}</Th><Th>{tr("Warranty")}</Th><Th num>{tr("Cost")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Change")}</span></Th></tr></thead>
            <tbody>{d.assets.map((a) => { const w = a.warranty_until ? dayDiff(a.warranty_until) : null; return <tr key={a.id}><Td><Link className="font-medium text-brand" href={`/assets/${a.id}`}>{a.name}</Link>{a.jobs > 0 && <span className="block text-xs text-muted">{a.jobs === 1 ? tr("1 open job") : tr("{0} open jobs", a.jobs)}</span>}{a.late && <Status tone="danger">{tr("Service overdue")}</Status>}</Td><Td>{a.branch}</Td><Td>{a.serial ?? "—"}</Td><Td>{a.warranty_until ? fmtDate(a.warranty_until) : "—"}{w !== null && w < 0 && <> <Status tone="neutral">{tr("Expired")}</Status></>}{w !== null && w >= 0 && w <= 30 && <> <Status tone="warn">{tr("{0}d left", w)}</Status></>}</Td><Td num>{a.cost_minor ? formatMinor(Number(a.cost_minor), ctx.company.currency) : "—"}</Td><Td><Status tone={a.status === "active" ? "ok" : a.status === "under_repair" ? "warn" : "neutral"}>{tr(titleCase(a.status))}</Status></Td>
              <Td>{a.status !== "disposed" && ctx.has("edit", "assets") && <form action={setAssetStatus} className="flex gap-0.5"><input type="hidden" name="id" value={a.id} /><select name="to" defaultValue={a.status} aria-label={tr("Status for {0}", a.name)} className="min-h-touch rounded-md border border-line-strong bg-surface px-1 text-xs"><option value="active">{tr("Active")}</option><option value="under_repair">{tr("Under repair")}</option><option value="disposed">{tr("Disposed")}</option></select><SubmitButton variant="secondary" pending="…">{tr("Set")}</SubmitButton></form>}</Td></tr>; })}</tbody></TableWrap>)}
        {canAdd && d.branches.length > 0 && <FormCard title={tr("Add an asset")}><form action={addAsset} className="space-y-2"><Select label={tr("Branch")} name="branch_id" options={branchOpts} /><Field label={tr("Name")} name="name" required /><div className="grid grid-cols-2 gap-2"><Field label={tr("Serial number")} name="serial" /><Field label={tr("Cost ({0})", ctx.company.currency)} name="cost" inputMode="decimal" /></div><Field label={tr("Warranty until")} name="warranty" type="date" /><Field label={tr("Notes")} name="notes" /><SubmitButton pending={tr("Adding…")}>{tr("Add asset")}</SubmitButton></form></FormCard>}
      </div>) : (<div className="space-y-3">
        {d.licences.length === 0 ? <StateMessage title={tr("No licences yet")}>{tr("Track permits and licences so renewals are never missed. They appear on the command centre 30 days before they expire.")}</StateMessage> : (
          <TableWrap label={tr("Licences")}><thead><tr><Th>{tr("Licence")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Expires")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Renew")}</span></Th></tr></thead>
            <tbody>{d.licences.map((l) => { const n = dayDiff(l.expires_on); const tone: Tone = n < 0 ? "danger" : n <= 30 ? "warn" : "ok"; return <tr key={l.id}><Td className="font-medium">{l.name}</Td><Td>{l.branch ?? tr("Company-wide")}</Td><Td>{fmtDate(l.expires_on)}</Td><Td><Status tone={tone}>{n < 0 ? tr("Expired {0}d ago", -n) : n <= 30 ? tr("Expires in {0}d", n) : tr("Valid")}</Status></Td>
              <Td>{ctx.has("edit", "assets") && <form action={renewLicence} className="flex gap-0.5"><input type="hidden" name="id" value={l.id} /><input type="date" name="expires_on" required aria-label={tr("New expiry for {0}", l.name)} className="min-h-touch rounded-md border border-line-strong bg-surface px-1 text-xs" /><SubmitButton variant="secondary" pending="…">{tr("Renew")}</SubmitButton></form>}</Td></tr>; })}</tbody></TableWrap>)}
        {canAdd && <FormCard title={tr("Add a licence or permit")}><form action={addLicence} className="space-y-2"><Field label={tr("Name")} name="name" required /><Select label={tr("Branch")} name="branch_id" placeholder={tr("Company-wide")} options={branchOpts} /><Field label={tr("Expires on")} name="expires_on" type="date" required /><Field label={tr("Notes")} name="notes" /><SubmitButton pending={tr("Adding…")}>{tr("Add licence")}</SubmitButton></form></FormCard>}
      </div>)}
    </>
  );
}
