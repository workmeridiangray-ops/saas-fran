import { loadLocale, pageTitle, tr } from "@/lib/t";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { branchOptions } from "@/lib/data/pickers";
import { CampaignForm, type CampaignValues } from "../../CampaignForm";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";

export const generateMetadata = pageTitle("Edit campaign");
export default async function EditCampaign({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "marketing", { action: "edit", module: "marketing", what: tr("campaigns") }); if (denied) return denied;
  const { id } = await params; const { err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => ({ c: await db.one<CampaignValues>("select xmin::text stamp, id, name, brief, to_char(starts_on,'YYYY-MM-DD') starts_on, to_char(ends_on,'YYYY-MM-DD') ends_on, budget_minor, steps, brand_id, array(select branch_id::text from campaign_branches where campaign_id = campaigns.id) branches from campaigns where id = $1 and company_id = $2 and status = 'draft'", [id, ctx.companyId]),
    branches: await branchOptions(db, ctx.companyId), brands: await db.q<{ id: string; name: string }>("select id, name from brands where company_id = $1 and status = 'active' order by name", [ctx.companyId]) }));
  if (!d.c) notFound();
  return <><PageHeader title={tr("Edit {0}", d.c.name)} /><Flash err={err} /><CampaignForm c={d.c} branches={d.branches} brands={d.brands} currency={ctx.company.currency} /></>;
}
