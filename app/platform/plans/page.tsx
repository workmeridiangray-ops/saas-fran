import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { requireStaff } from "@/lib/platform";
import { newPlanVersion } from "../actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, TableWrap, Td, Th } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate } from "@/lib/format";

export const generateMetadata = pageTitle("Plans");

export default async function Plans({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const staff = await requireStaff(); const { ok, err } = await searchParams;
  const d = await asService(async (db) => ({
    versions: await db.q<{ plan_id: string; version: number; monthly_price_minor: string; currency: string; max_branches: number | null; max_users: number | null; storage_mb: number | null; modules: string[]; created_at: string; subs: string }>("select v.*, (select count(*) from subscriptions s where s.plan_id = v.plan_id and s.plan_version = v.version) subs from plan_versions v order by v.plan_id, v.version desc"),
    plans: await db.q<{ id: string; name: string }>("select id, name from plans order by 1"),
  }));
  const lim = (n: number | null) => (n === null ? "∞" : n.toLocaleString("en"));
  return (
    <>
      <PageHeader title={tr("Plans")} description={tr("Versions are immutable. Editing a plan publishes a new version; existing subscribers keep theirs until they change plan or renew onto it by choice.")} /><Flash ok={ok} err={err} />
      <TableWrap label={tr("Plan versions")}><thead><tr><Th>{tr("Plan")}</Th><Th num>{tr("Version")}</Th><Th num>{tr("Price / month")}</Th><Th num>{tr("Branches")}</Th><Th num>{tr("Users")}</Th><Th num>{tr("Storage MB")}</Th><Th>{tr("Modules")}</Th><Th num>{tr("Subscribers")}</Th><Th>{tr("Published")}</Th></tr></thead>
        <tbody>{d.versions.map((v) => <tr key={v.plan_id + v.version}><Td className="font-medium">{v.plan_id}</Td><Td num>v{v.version}</Td><Td num>{formatMinor(Number(v.monthly_price_minor), v.currency)}</Td><Td num>{lim(v.max_branches)}</Td><Td num>{lim(v.max_users)}</Td><Td num>{lim(v.storage_mb)}</Td><Td className="text-xs text-muted">{v.modules.join(", ")}</Td><Td num>{v.subs}</Td><Td>{fmtDate(v.created_at)}</Td></tr>)}</tbody></TableWrap>
      {staff.role === "super_admin" && <div className="mt-3"><FormCard title={tr("Publish a new version")}><form action={newPlanVersion} className="space-y-2">
        <Select label={tr("Plan")} name="plan_id" options={d.plans.map((p) => ({ value: p.id, label: p.name }))} /><Field label={tr("Price per month (USD)")} name="price" inputMode="decimal" required />
        <div className="grid grid-cols-3 gap-2"><Field label={tr("Max branches")} name="max_branches" type="number" hint={tr("Blank = unlimited")} /><Field label={tr("Max users")} name="max_users" type="number" /><Field label={tr("Storage MB")} name="storage_mb" type="number" /></div>
        <Field label={tr("Modules (comma separated)")} name="modules" required defaultValue="tasks,documents,tickets,people" /><SubmitButton pending={tr("Publishing…")}>{tr("Publish version")}</SubmitButton></form></FormCard></div>}
    </>
  );
}
