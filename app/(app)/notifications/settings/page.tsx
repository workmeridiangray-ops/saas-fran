import { loadLocale, pageTitle, tr } from "@/lib/t";
import { redirect } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { ButtonLink, PageHeader } from "@/components/ui";
import { FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { AREAS } from "./areas";
import { saveMutes } from "./actions";

export const generateMetadata = pageTitle("Notification settings");

export default async function NotificationSettings({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); if (ctx.externalKind) redirect("/portal"); const { ok, err } = await searchParams;
  const off = new Set((await asUser(ctx.user.id, (db) => db.q<{ area: string }>("select area from notification_mutes where company_id = $1 and user_id = $2", [ctx.companyId, ctx.user.id]))).map((r) => r.area));
  const LABEL: Record<string, string> = { tasks: tr("Tasks given to you, and late ones"), approvals: tr("Requests and decisions"), tickets: tr("Tickets"), announcements: tr("Announcements"), inspections: tr("Inspections and corrective actions"), training: tr("Training"), roster: tr("Shifts and leave"), time: tr("Your hours"), purchasing: tr("Orders and supplier messages"), campaigns: tr("Campaigns"), franchise: tr("Franchise agreements and applicants"), records: tr("Your company's own records") };
  return (
    <>
      <PageHeader title={tr("Notification settings")} description={tr("Choose what you're told about in {0}. This only affects you.", ctx.company.name)} actions={<ButtonLink href="/notifications">{tr("Notifications")}</ButtonLink>} />
      <Flash ok={ok} err={err} />
      <FormCard><form action={saveMutes} className="space-y-1"><fieldset><legend className="mb-0.5 text-sm font-medium">{tr("Tell me about")}</legend>{AREAS.map((a) => <label key={a} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="on" value={a} defaultChecked={!off.has(a)} /> {LABEL[a]}</label>)}</fieldset>
        <p className="text-sm text-muted">{tr("Work still shows on your home page, whatever you choose here.")}</p><SubmitButton>{tr("Save")}</SubmitButton></form></FormCard>
    </>
  );
}
