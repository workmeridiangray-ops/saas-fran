import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asService, asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { allowAccess, askForHelp, declineAccess, endAccess } from "./actions";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash, NoAccess } from "@/components/ui/flash";
import { ButtonLink, PageHeader, Panel, Status } from "@/components/ui";
import { HELP_STATUS, HELP_TONE } from "@/lib/support";
import { fmtDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("Get help");

export default async function Support({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); if (ctx.externalKind || ctx.supportUntil) return <NoAccess what={tr("help requests")} />;
  const { ok, err } = await searchParams, decides = ctx.can("configure", "users"), when = (v: string) => fmtDateTime(v, ctx.company.timezone);
  const d = await asUser(ctx.user.id, async (db) => ({
    mine: await db.q<{ id: string; number: string; subject: string; status: string; updated_at: string }>("select id, number, subject, status, updated_at from support_requests where company_id = $1 order by status = 'solved', updated_at desc limit 50", [ctx.companyId]),
    asks: await db.q<{ id: string; staff_user_id: string; reason: string; hours: number }>("select id, staff_user_id, reason, hours from support_access_requests where company_id = $1 and status = 'pending' order by created_at", [ctx.companyId]),
    grants: decides ? await db.q<{ id: string; staff_user_id: string; reason: string; created_at: string; expires_at: string; ended_at: string | null; last_opened_at: string | null; live: boolean }>("select id, staff_user_id, reason, created_at, expires_at, ended_at, last_opened_at, ended_at is null and expires_at > now() live from support_access_grants where company_id = $1 order by created_at desc limit 10", [ctx.companyId]) : [],
  }));
  const ids = [...new Set([...d.asks, ...d.grants].map((x) => x.staff_user_id))];
  const names = new Map((ids.length ? await asService((db) => db.q<{ id: string; n: string }>("select id, coalesce(nullif(display_name,''), email) n from profiles where id = any($1)", [ids])) : []).map((p) => [p.id, p.n]));
  return (
    <>
      <PageHeader title={tr("Get help")} description={tr("Ask the Network Manager team. For something at a branch, open a ticket instead.")} actions={<ButtonLink href="/help">{tr("Read the guides")}</ButtonLink>} />
      <Flash ok={ok} err={err} />
      {decides && d.asks.map((a) => <div key={a.id} className="mb-2 max-w-prose"><Panel title={tr("{0} from support asks to look at your workspace", names.get(a.staff_user_id) ?? tr("Someone"))}>
        <p className="text-sm">{a.reason}</p><p className="mt-0.5 text-sm text-muted">{a.hours === 1 ? tr("For 1 hour, read only. Private staff details and pay stay hidden. You can end it at any time.") : tr("For {0} hours, read only. Private staff details and pay stay hidden. You can end it at any time.", a.hours)}</p>
        <form className="mt-1 flex gap-1" action={allowAccess}><input type="hidden" name="id" value={a.id} /><SubmitButton>{tr("Allow access")}</SubmitButton><SubmitButton variant="secondary" formAction={declineAccess}>{tr("Decline")}</SubmitButton></form></Panel></div>)}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <FormCard title={tr("Ask a question or report a problem")}><form action={askForHelp} className="space-y-2">
          <Select label={tr("What is it about?")} name="category" options={[{ value: "question", label: tr("How to do something") }, { value: "problem", label: tr("Something isn't working") }, { value: "billing", label: tr("Plan and invoices") }, { value: "idea", label: tr("An idea") }]} />
          <Field label={tr("Subject")} name="subject" required maxLength={150} /><TextArea label={tr("Details")} name="body" rows={5} required /><p className="text-xs text-muted">{tr("Never send a password. We don't need it and won't ask for it.")}</p><SubmitButton pending={tr("Sending…")}>{tr("Send")}</SubmitButton></form></FormCard>
        <div className="space-y-3">
          <Panel title={tr("Your requests")}>{d.mine.length === 0 ? <p className="text-sm text-muted">{tr("None yet.")}</p> : <ul className="divide-y divide-line">{d.mine.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 py-1 text-sm"><span><Link className="font-medium text-brand" href={`/support/${r.id}`}>{r.subject}</Link><span className="block text-xs text-muted">#{r.number} · {when(r.updated_at)}</span></span><Status tone={HELP_TONE[r.status]!}>{tr(HELP_STATUS[r.status]!)}</Status></li>)}</ul>}</Panel>
          {decides && <Panel title={tr("Who from support has had access")}>{d.grants.length === 0 ? <p className="text-sm text-muted">{tr("Nobody. Support can't open your workspace unless you allow it.")}</p> : <ul className="divide-y divide-line">{d.grants.map((g) => <li key={g.id} className="flex items-center justify-between gap-2 py-1 text-sm"><span><span className="font-medium">{names.get(g.staff_user_id)}</span><span className="block">{g.reason}</span><span className="block text-xs text-muted">{when(g.created_at)} – {when(g.ended_at ?? g.expires_at)} · {g.last_opened_at ? tr("last opened {0}", when(g.last_opened_at)) : tr("never opened")}</span></span>
            {g.live ? <form action={endAccess}><input type="hidden" name="id" value={g.id} /><SubmitButton variant="danger">{tr("End access")}</SubmitButton></form> : <Status tone="neutral">{tr("Ended")}</Status>}</li>)}</ul>}</Panel>}
        </div>
      </div>
    </>
  );
}
