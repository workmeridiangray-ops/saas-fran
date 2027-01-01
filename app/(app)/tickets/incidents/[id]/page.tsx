import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { updateIncident } from "../../actions";
import { Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, Status } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import { STAGE } from "@/lib/rules/incident";

export const generateMetadata = pageTitle("Major incident");

export default async function Incident({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tickets", { module: "tickets", what: tr("incidents") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const m = await db.one<{ title: string; impact: string; stage: string; lead_id: string; lead: string | null; branch_ids: string[]; declared_at: string; ended_at: string | null; review: string | null }>("select m.title, m.impact, m.stage, m.lead_id, m.branch_ids, m.declared_at, m.ended_at, m.review, coalesce(nullif(p.display_name,''), p.email) lead from major_incidents m left join profiles p on p.id = m.lead_id where m.ticket_id = $1", [id]);
    return m ? { m, ticket: await db.one<{ number: string }>("select number from tickets where id = $1", [id]), branches: await db.q<{ name: string }>("select name from branches where id = any ($1) order by name", [m.branch_ids]),
      updates: await db.q<{ id: string; stage: string; body: string; at: string; who: string | null }>("select u.id, u.stage, u.body, u.at, coalesce(nullif(p.display_name,''), p.email) who from incident_updates u left join profiles p on p.id = u.author_id where u.ticket_id = $1 order by u.at desc", [id]) } : null; });
  if (!d) notFound(); const { m } = d, over = m.stage === "over", may = !over && (m.lead_id === ctx.user.id || (ctx.has("edit", "tickets") && !!d.ticket)), hidden = m.branch_ids.length - d.branches.length;
  const mins = Math.max(1, Math.round(((m.ended_at ? new Date(m.ended_at).getTime() : Date.now()) - new Date(m.declared_at).getTime()) / 60_000)), lasted = mins < 120 ? tr("{0} min", mins) : mins < 2880 ? tr("{0} hours", Math.round(mins / 60)) : tr("{0} days", Math.round(mins / 1440));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/tickets/incidents" className="text-brand underline">{tr("Major incidents")}</Link> / {m.title}</nav>
      <PageHeader title={m.title} description={tr("Led by {0} · started {1} · {2}", m.lead ?? "—", fmtDateTime(m.declared_at, ctx.company.timezone), over ? tr("lasted {0}", lasted) : tr("going on for {0}", lasted))} actions={<Status tone={over ? "ok" : m.stage === "watching" ? "warn" : "danger"}>{tr(STAGE[m.stage]!)}</Status>} />
      <Flash ok={ok} err={err} />
      <div className="grid items-start gap-3 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-3">
          {m.review && <Panel title={tr("What caused it and what will change")}><p className="max-w-prose whitespace-pre-wrap text-sm">{m.review}</p></Panel>}
          <Panel title={tr("What has happened")}><ol className="divide-y divide-line">{d.updates.map((u) => <li key={u.id} className="py-1.5"><p className="text-sm text-muted">{fmtDateTime(u.at, ctx.company.timezone)} · {u.who ?? "—"} · {tr(STAGE[u.stage]!)}</p><p className="max-w-prose whitespace-pre-wrap text-sm">{u.body}</p></li>)}</ol></Panel>
        </div>
        <div className="space-y-3">
          <Panel title={tr("Affected")}><p className="whitespace-pre-wrap text-sm">{m.impact}</p><ul className="mt-1 list-disc pl-3 text-sm">{d.branches.map((b) => <li key={b.name}>{b.name}</li>)}{hidden > 0 && <li className="text-muted">{tr("and {0} more", hidden)}</li>}</ul>{d.ticket && <p className="mt-1 text-sm"><Link className="inline-flex min-h-touch items-center font-medium text-brand" href={`/tickets/${id}`}>{tr("Ticket {0}", d.ticket.number)}</Link></p>}</Panel>
          {may && <Panel title={tr("Send an update")}><form action={updateIncident} className="space-y-2"><input type="hidden" name="id" value={id} /><Select label={tr("Where things stand")} name="stage" defaultValue={m.stage} options={Object.entries(STAGE).map(([k, l]) => ({ value: k, label: tr(l) }))} /><TextArea label={tr("Update for the branches")} name="body" rows={3} required /><TextArea label={tr("If it's over: what caused it and what will change")} name="review" rows={3} /><SubmitButton pending={tr("Sending…")}>{tr("Send update")}</SubmitButton></form></Panel>}
        </div>
      </div>
    </>
  );
}
