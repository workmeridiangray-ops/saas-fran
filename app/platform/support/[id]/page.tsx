import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asService } from "@/lib/db";
import { requireStaff } from "@/lib/platform";
import { answer, askAccess } from "../actions";
import { Access } from "../Access";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Status } from "@/components/ui";
import { SupportThread, type ThreadMessage } from "@/components/SupportThread";
import { HELP_STATUS, HELP_TONE } from "@/lib/support";

export default async function Answer({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const staff = await requireStaff(); const { id } = await params, { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asService(async (db) => { const r = await db.one<{ number: string; subject: string; status: string; company_id: string; company: string }>("select r.number, r.subject, r.status, r.company_id, c.name company from support_requests r join companies c on c.id = r.company_id where r.id = $1", [id]);
    return r ? { r, messages: await db.q<ThreadMessage>("select m.id, m.from_staff, m.body, m.created_at, coalesce(nullif(p.display_name,''), p.email) author from support_messages m left join profiles p on p.id = m.author_id where m.request_id = $1 order by m.created_at", [id]) } : null; });
  if (!d) notFound(); const { r } = d;
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/platform/support" className="text-brand underline">{tr("Support")}</Link> / #{r.number}</nav>
      <PageHeader title={r.subject} description={r.company} actions={<Status tone={HELP_TONE[r.status]!}>{tr(HELP_STATUS[r.status]!)}</Status>} /><Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 lg:grid-cols-[2fr_1fr]">
        <div><SupportThread messages={d.messages} /><div className="mt-3"><FormCard><form action={answer} className="space-y-2"><input type="hidden" name="id" value={id} /><TextArea label={tr("Your answer")} name="body" rows={5} required /><SubmitButton pending={tr("Sending…")}>{tr("Send answer")}</SubmitButton></form></FormCard></div></div>
        <Access companyId={r.company_id} staffId={staff.user.id}><form action={askAccess} className="space-y-2"><input type="hidden" name="id" value={id} /><Field label={tr("What do you need to look at?")} name="reason" required hint={tr("The customer reads this before they decide.")} /><Select label={tr("For how long")} name="hours" defaultValue="4" options={[{ value: "1", label: tr("1 hour") }, { value: "4", label: tr("4 hours") }, { value: "24", label: tr("1 day") }, { value: "72", label: tr("3 days") }]} /><SubmitButton variant="secondary">{tr("Ask for access")}</SubmitButton></form></Access>
      </div>
    </>
  );
}
