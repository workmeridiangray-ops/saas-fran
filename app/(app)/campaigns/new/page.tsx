import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { branchOptions } from "@/lib/data/pickers";
import { CampaignForm } from "../CampaignForm";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";

export const generateMetadata = pageTitle("New campaign");
export default async function NewCampaign({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "marketing", { action: "create", module: "marketing", what: tr("campaigns") }); if (denied) return denied;
  const { err } = await searchParams; const d = await asUser(ctx.user.id, async (db) => ({ branches: await branchOptions(db, ctx.companyId), brands: await db.q<{ id: string; name: string }>("select id, name from brands where company_id = $1 and status = 'active' order by name", [ctx.companyId]) }));
  return <><PageHeader title={tr("New campaign")} description={tr("Write the brief, choose the branches and list what each one does. It goes out once someone else has approved it.")} /><Flash err={err} /><CampaignForm {...d} currency={ctx.company.currency} /></>;
}
