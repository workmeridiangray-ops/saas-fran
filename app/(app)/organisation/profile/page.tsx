import { Stamp } from "@/lib/stale";
import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { ButtonLink, PageHeader } from "@/components/ui";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { dateLocale } from "@/lib/format";
import { saveProfile } from "./actions";

export const generateMetadata = pageTitle("Company profile");

export default async function Profile({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "organisation", { action: "configure", what: tr("company settings") }); if (denied) return denied;
  const { ok, err } = await searchParams;
  const c = (await asUser(ctx.user.id, (db) => db.one<{ stamp: string; country: string; tolerance: string }>("select xmin::text stamp, country, till_tolerance_minor::text tolerance from companies where id = $1", [ctx.companyId])))!;
  const month = (n: number) => new Date(Date.UTC(2026, n - 1, 1)).toLocaleDateString(dateLocale(), { month: "long", timeZone: "UTC" });
  return (
    <>
      <PageHeader title={tr("Company profile")} description={tr("The basics everything else uses. Changes are recorded in the set-up history.")} actions={<ButtonLink href="/organisation">{tr("Organisation")}</ButtonLink>} />
      <Flash ok={ok} err={err} />
      <FormCard><form action={saveProfile} className="space-y-2"><Stamp v={c.stamp} />
        <Field label={tr("Company name")} name="name" required maxLength={120} defaultValue={ctx.company.name} />
        <div className="grid gap-2 sm:grid-cols-2">
          <Select label={tr("How does your network operate?")} name="model" defaultValue={ctx.company.operatingModel} options={[{ value: "company_owned", label: tr("Company-owned branches") }, { value: "franchise", label: tr("Franchises") }, { value: "mixed", label: tr("Mixed: owned and franchised") }, { value: "internal", label: tr("Private internal operations") }, { value: "service_network", label: tr("Service network") }]} />
          <Select label={tr("Industry")} name="industry" defaultValue={ctx.company.industry} options={[{ value: "restaurants", label: tr("Restaurants and food") }, { value: "printing", label: tr("Printing") }, { value: "retail", label: tr("Retail") }, { value: "education", label: tr("Education") }, { value: "services", label: tr("Services") }, { value: "general", label: tr("Other") }]} />
          <Field label={tr("Country (2 letters)")} name="country" required maxLength={2} defaultValue={c.country} />
          <Field label={tr("Time zone")} name="timezone" required defaultValue={ctx.company.timezone} hint={tr("Branch deadlines can use their own time zone.")} />
          <Select label={tr("Financial year starts in")} name="year_starts" defaultValue={String(ctx.company.yearStarts)} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: month(i + 1) }))} hint={tr("Used in comparisons and the accounting export.")} />
          <Field label={tr("Till difference to allow ({0})", ctx.company.currency)} name="tolerance" inputMode="decimal" defaultValue={(Number(c.tolerance) / 100).toFixed(2)} hint={tr("Above this, daily sales need an explanation.")} />
        </div>
        <p className="text-sm text-muted">{tr("Currency: {0}. It can't be changed, because amounts already recorded would take on a new meaning.", ctx.company.currency)}</p>
        <SubmitButton>{tr("Save")}</SubmitButton></form></FormCard>
    </>
  );
}
