import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { createBranch } from "../actions";
import { Position } from "../Position";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";
import { loadFields } from "@/lib/studio";
import { CustomFields } from "@/components/studio/CustomFields";

export const generateMetadata = pageTitle("Add branch");

export default async function NewBranch({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "branches", { action: "create", what: tr("adding branches") }); if (denied) return denied;
  const { err } = await searchParams;
  const o = await asUser(ctx.user.id, async (db) => ({
    brands: await db.q<{ id: string; name: string }>("select id, name from brands where company_id=$1 and status='active' order by name", [ctx.companyId]),
    regions: await db.q<{ id: string; name: string }>("select id, name from regions where company_id=$1 and status='active' order by name", [ctx.companyId]),
    entities: await db.q<{ id: string; name: string }>("select id, name from legal_entities where company_id=$1 and status='active' order by name", [ctx.companyId]),
    partners: await db.q<{ id: string; name: string }>("select id, name from franchise_partners where company_id=$1 and status='active' order by name", [ctx.companyId]),
    defs: await loadFields(db, ctx.companyId, "branches"),
  }));
  const pick = (r: { id: string; name: string }[]) => r.map((x) => ({ value: x.id, label: x.name }));
  const upgrade = err?.includes("plan limit");
  return (
    <>
      <PageHeader title={tr("Add branch")} description={tr("Brands, regions and partners are optional. Add them under Organisation when you need them.")} />
      <Flash err={err} />
      {upgrade && <p className="mb-2 text-sm"><Link href="/billing" className="font-medium text-brand">{tr("See plans and upgrade")}</Link></p>}
      <FormCard>
        <form action={createBranch} className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Branch name")} name="name" required /><Field label={tr("Code")} name="code" required hint={tr("Short and unique, for example DT1.")} maxLength={12} /></div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Select label={tr("Brand")} name="brand_id" options={pick(o.brands)} placeholder={tr("None")} />
            <Select label={tr("Region")} name="region_id" options={pick(o.regions)} placeholder={tr("None")} />
            <Select label={tr("Legal entity")} name="legal_entity_id" options={pick(o.entities)} placeholder={tr("None")} />
            <Select label={tr("Status")} name="status" options={[{ value: "active", label: tr("Active (open now)") }, { value: "opening", label: tr("Opening (being set up)") }]} />
          </div>
          {ctx.company.operatingModel !== "company_owned" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Select label={tr("Ownership")} name="ownership" options={[{ value: "company", label: tr("Company-owned") }, { value: "franchise", label: tr("Franchise") }]} />
              <Select label={tr("Franchise partner")} name="partner_id" options={pick(o.partners)} placeholder={tr("Only for franchises")} hint={tr("Add partners under Organisation first.")} />
            </div>
          )}
          <Field label={tr("Time zone")} name="timezone" defaultValue={ctx.company.timezone} hint={tr("Task and checklist deadlines use this zone.")} />
          <Field label={tr("Address")} name="address" /><Field label={tr("Phone")} name="phone" type="tel" /><Position />
          <CustomFields defs={o.defs} />
          <div className="flex gap-1"><SubmitButton pending={tr("Adding…")}>{tr("Add branch")}</SubmitButton><Link href="/branches" className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div>
        </form>
      </FormCard>
    </>
  );
}
