import { todayIn } from "@/lib/format";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { scheduleInspection } from "../actions";
import { branchOptions, memberOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";

export const generateMetadata = pageTitle("Schedule inspection");

export default async function NewInspection({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "inspections", { action: "create", module: "inspections", what: tr("scheduling inspections") }); if (denied) return denied;
  const { err } = await searchParams;
  const o = await asUser(ctx.user.id, async (db) => ({ branches: await branchOptions(db, ctx.companyId), people: await memberOptions(db, ctx.companyId), templates: await db.q<{ id: string; name: string }>("select id, name from inspection_templates where company_id = $1 and status = 'active' order by name", [ctx.companyId]) }));
  return (
    <>
      <PageHeader title={tr("Schedule inspection")} /><Flash err={err} />
      <FormCard><form action={scheduleInspection} className="space-y-2">
        <Select label={tr("Branch")} name="branch_id" options={o.branches.map((b) => ({ value: b.id, label: b.name }))} />
        <Select label={tr("Template")} name="template_id" options={o.templates.map((t) => ({ value: t.id, label: t.name }))} />
        <Select label={tr("Inspector")} name="inspector_id" defaultValue={ctx.user.id} options={o.people.map((p) => ({ value: p.user_id, label: p.name }))} />
        <Field label={tr("Date")} name="date" type="date" required defaultValue={todayIn(ctx.company.timezone)} />
        <div className="flex gap-1"><SubmitButton pending={tr("Scheduling…")}>{tr("Schedule")}</SubmitButton><Link href="/inspections" className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div>
      </form></FormCard>
    </>
  );
}
