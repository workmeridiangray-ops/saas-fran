import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asService, asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { replyHelp, solveHelp } from "../actions";
import { FormCard, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Status } from "@/components/ui";
import { SupportThread, type ThreadMessage } from "@/components/SupportThread";
import { HELP_STATUS, HELP_TONE } from "@/lib/support";

export default async function HelpRequest({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const { id } = await params, { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await asUser(ctx.user.id, (db) => db.one<{ number: string; subject: string; status: string }>("select number, subject, status from support_requests where id = $1 and company_id = $2", [id, ctx.companyId])); if (!r) notFound();
  const messages = await asService((db) => db.q<ThreadMessage>("select m.id, m.from_staff, m.body, m.created_at, coalesce(nullif(p.display_name,''), p.email) author from support_messages m left join profiles p on p.id = m.author_id where m.request_id = $1 and m.company_id = $2 order by m.created_at", [id, ctx.companyId]));
  return (
    <div className="max-w-prose">
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/support" className="text-brand underline">{tr("Get help")}</Link> / #{r.number}</nav>
      <PageHeader title={r.subject} actions={<Status tone={HELP_TONE[r.status]!}>{tr(HELP_STATUS[r.status]!)}</Status>} /><Flash ok={ok} err={err} />
      <SupportThread messages={messages} zone={ctx.company.timezone} />
      <div className="mt-3"><FormCard><form action={replyHelp} className="space-y-2"><input type="hidden" name="id" value={id} /><TextArea label={r.status === "solved" ? tr("Write again to reopen it") : tr("Your message")} name="body" rows={4} /><div className="flex gap-1"><SubmitButton pending={tr("Sending…")}>{tr("Send")}</SubmitButton>{r.status !== "solved" && <SubmitButton variant="secondary" formAction={solveHelp}>{tr("It's solved")}</SubmitButton>}</div></form></FormCard></div>
    </div>
  );
}
