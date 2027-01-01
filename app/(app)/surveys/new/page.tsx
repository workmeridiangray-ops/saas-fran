import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { branchOptions } from "@/lib/data/pickers";
import { Flash } from "@/components/ui/flash";
import { PageHeader } from "@/components/ui";
import { SurveyForm } from "../SurveyForm";

export const generateMetadata = pageTitle("New survey");
export default async function NewSurvey({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "marketing", { action: "create", module: "marketing", what: tr("customer feedback") }); if (denied) return denied;
  const branches = await asUser(ctx.user.id, async (db) => (await branchOptions(db, ctx.companyId)).map((b) => ({ value: b.id, label: b.name })));
  return <><PageHeader title={tr("New survey")} description={tr("Each branch gets its own link and a poster with a QR code. Customers answer on their phone, without an account.")} /><Flash err={(await searchParams).err} /><SurveyForm branches={branches} /></>;
}
