import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { declineCredit, issueCredit, moveStatement, openDispute, proposeCredit, rejectDispute, upholdDispute } from "../actions";
import { Field, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Alert, ButtonLink, PageHeader, Panel, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, fmtDateTime, titleCase } from "@/lib/format";

const TONE: Record<string, Tone> = { draft: "neutral", in_review: "info", approved: "ok", issued: "warn", void: "neutral" };

export default async function StatementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "royalties", { module: "royalties", what: tr("royalty statements") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const s = await db.one<{ id: string; number: string | null; period: string; status: string; base_minor: string; royalty_minor: string; minimum_applied: boolean; due_date: string | null; review_reason: string | null; issued_at: string | null; rule_version: number; rule_type: string; rate_bp: number | null; minimum_minor: string | null; fixed_minor: string | null; branch: string; partner: string; preparer: string | null; approver: string | null; prepared_by: string; outstanding: string }>(
      `select s.id, s.number, s.period::text, s.status, s.base_minor, s.royalty_minor, s.minimum_applied, s.due_date::text, s.review_reason, s.issued_at, s.rule_version, r.type rule_type, r.rate_bp, r.minimum_minor::text, r.fixed_minor::text, b.name branch, p.name partner, s.prepared_by,
              coalesce(nullif(pp.display_name,''), pp.email) preparer, coalesce(nullif(pa.display_name,''), pa.email) approver, case when s.status = 'issued' then app.statement_outstanding(s.id) else s.royalty_minor end::text outstanding
         from statements s join royalty_rules r on r.id = s.rule_id join branches b on b.id = s.branch_id join franchise_partners p on p.id = s.partner_id left join profiles pp on pp.id = s.prepared_by left join profiles pa on pa.id = s.approved_by where s.id = $1`, [id]);
    const solo = (await db.one<{ s: boolean }>("select app.sole_member($1) s", [ctx.companyId]))!.s;   // same rule the database applies
    return s ? { solo, s,
      credits: await db.q<{ id: string; number: string | null; amount_minor: string; reason: string; status: string; mine: boolean; who: string | null; decision_note: string; created_at: string }>("select c.id, c.number, c.amount_minor, c.reason, c.status, c.proposed_by = $2 mine, p.name who, c.decision_note, c.created_at from credit_notes c left join public.company_people(c.company_id) p on p.user_id = c.proposed_by where c.statement_id = $1 order by c.created_at", [id, ctx.user.id]),
      disputes: await db.q<{ id: string; reason: string; status: string; resolution: string; who: string | null; opened_at: string }>("select d.id, d.reason, d.status, d.resolution, p.name who, d.opened_at from statement_disputes d left join public.company_people(d.company_id) p on p.user_id = d.opened_by where d.statement_id = $1 order by d.opened_at desc", [id]),
      alloc: await db.q<{ amount_minor: string; received_on: string; reference: string }>("select a.amount_minor, pp.received_on::text, pp.reference from payment_allocations a join partner_payments pp on pp.id = a.payment_id where a.statement_id = $1 order by pp.received_on", [id]) } : null;
  });
  if (!d) notFound(); const { s } = d; const m = (n: number | string) => formatMinor(Number(n), ctx.company.currency);
  const approve = ctx.has("approve", "royalties") && (s.prepared_by !== ctx.user.id || d.solo);   // a different person must approve, unless there is only one member
  const act = (to: string, label: string, variant: "primary" | "secondary" | "danger" = "primary", extra?: React.ReactNode) => <form key={to} action={moveStatement} className="flex flex-wrap items-end gap-1"><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value={to} />{extra}<SubmitButton variant={variant} pending="…">{label}</SubmitButton></form>;
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/royalties" className="text-brand underline">{tr("Sales & royalties")}</Link> / {s.number ?? tr("Draft statement")}</nav>
      <PageHeader title={`${s.partner} · ${s.period.slice(0, 7)}`} description={`${s.branch}${s.number ? ` · ${s.number}` : ""}`} actions={<>{s.status === "issued" && <ButtonLink href={`/print/statement/${id}`}>{tr("Print or save as PDF")}</ButtonLink>}<Status tone={TONE[s.status] ?? "neutral"}>{tr(titleCase(s.status))}</Status></>} />
      <Flash ok={ok} err={err} />
      {s.review_reason && s.status === "draft" && <div className="mb-2 max-w-prose"><Alert tone="warn" title={tr("Sent back for correction")}>{s.review_reason}</Alert></div>}
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={tr("Calculation")}><dl className="space-y-1 text-sm"><div className="flex justify-between"><dt className="text-muted">{tr("Net sales (after exclusions and adjustments)")}</dt><dd className="num">{m(s.base_minor)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">{tr("Rule v{0}", s.rule_version)}</dt><dd>{s.rule_type === "fixed" ? tr("Fixed {0}", m(s.fixed_minor!)) : `${(s.rate_bp! / 100).toFixed(2)}%${s.rule_type === "percent_with_minimum" ? tr(", minimum {0}", m(s.minimum_minor!)) : ""}`}</dd></div>
          {s.minimum_applied && <p className="text-xs text-warn">{tr("The minimum guarantee applied.")}</p>}
          <div className="flex justify-between border-t border-line pt-1 text-base font-semibold"><dt>{tr("Royalty due")}</dt><dd className="num">{m(s.royalty_minor)}</dd></div></dl>
          <p className="mt-2 text-xs text-muted">{tr("Prepared by {0}{1}{2}", s.preparer ?? "—", s.approver ? tr(" · approved by {0}", s.approver) : "", s.issued_at ? tr(" · issued {0}", fmtDateTime(s.issued_at, ctx.company.timezone)) : "")}</p></Panel>
        <Panel title={tr("Workflow")}>
          <div className="space-y-2">
            {s.status === "draft" && <>{act("in_review", tr("Send for review"))}{act("void", tr("Void draft"), "danger")}</>}
            {s.status === "in_review" && (approve ? <>{act("approved", tr("Approve"))}{act("draft", tr("Send back with a reason"), "secondary", <Field label={tr("What needs fixing")} name="reason" required />)}</> : <p className="text-sm text-muted">{tr("Waiting for someone with approval authority. {0}", s.prepared_by === ctx.user.id ? tr("You prepared this, so someone else must approve it.") : "")}</p>)}
            {s.status === "approved" && approve && <>{act("issued", tr("Issue to partner"), "primary", <Field label={tr("Payment terms (days)")} name="days" type="number" defaultValue="14" min={1} max={120} />)}{act("void", tr("Void"), "danger")}</>}
            {s.status === "issued" && <p className="text-sm">{tr("Issued statements can't be changed. Correct them with a credit note, or an adjustment on the next statement.")}</p>}
          </div></Panel>
        {s.status === "issued" && <Panel title={tr("Payment status")} className="lg:col-span-2"><p className="text-sm">{tr("Due {0} · outstanding", fmtDate(s.due_date))} <strong className="tabular-nums">{m(s.outstanding)}</strong></p>
          {d.alloc.length > 0 && <TableWrap label={tr("Payments applied")}><thead><tr><Th>{tr("Received")}</Th><Th>{tr("Reference")}</Th><Th num>{tr("Applied")}</Th></tr></thead><tbody>{d.alloc.map((a, i) => <tr key={i}><Td>{fmtDate(a.received_on)}</Td><Td>{a.reference || "—"}</Td><Td num>{m(a.amount_minor)}</Td></tr>)}</tbody></TableWrap>}
          {Number(s.outstanding) > 0 && <p className="mt-1 text-sm"><Link className="font-medium text-brand" href="/royalties?tab=payments">{tr("Record a payment")}</Link></p>}</Panel>}
        {s.status === "issued" && <Panel title={tr("Credit notes")}>
          {d.credits.length === 0 ? <p className="text-sm text-muted">{tr("None yet.")}</p> : <ul className="divide-y divide-line">{d.credits.map((c) => <li key={c.id} className="space-y-1 py-1 text-sm"><div className="flex flex-wrap items-center justify-between gap-1"><span><span className="font-medium">{c.number ?? tr("Credit note")}</span> · <span className="tabular-nums">{m(c.amount_minor)}</span></span><Status tone={c.status === "issued" ? "ok" : c.status === "proposed" ? "info" : "neutral"}>{tr(titleCase(c.status))}</Status></div>
            <p className="break-words text-muted">{c.reason}{c.decision_note && ` · ${c.decision_note}`}</p><p className="text-xs text-muted">{c.who ?? "—"}, {fmtDateTime(c.created_at, ctx.company.timezone)}</p>
            {c.status === "proposed" && ctx.has("approve", "royalties") && (c.mine && !d.solo ? <p className="text-xs text-muted">{tr("You proposed this, so someone else must approve it.")}</p> : <form className="flex flex-wrap items-end gap-1"><input type="hidden" name="id" value={id} /><input type="hidden" name="credit_id" value={c.id} /><button formAction={issueCredit} className="min-h-touch rounded-md bg-brand px-3 text-sm font-medium text-white">{tr("Issue credit note")}</button><button formAction={declineCredit} className="min-h-touch rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("Decline")}</button></form>)}</li>)}</ul>}
          {ctx.has("create", "royalties") && Number(s.outstanding) > 0 && !d.credits.some((c) => c.status === "proposed") && <form action={proposeCredit} className="mt-1.5 space-y-1.5 border-t border-line pt-1.5"><input type="hidden" name="id" value={id} /><Field label={tr("Amount to credit ({0})", ctx.company.currency)} name="amount" inputMode="decimal" required /><Field label={tr("Why")} name="reason" required maxLength={500} /><SubmitButton variant="secondary">{tr("Propose credit note")}</SubmitButton></form>}</Panel>}
        {s.status === "issued" && <Panel title={tr("Disputes")}>
          {d.disputes.length === 0 ? <p className="text-sm text-muted">{tr("None yet.")}</p> : <ul className="divide-y divide-line">{d.disputes.map((x) => <li key={x.id} className="space-y-1 py-1 text-sm"><div className="flex flex-wrap items-center justify-between gap-1"><span className="text-xs text-muted">{x.who ?? "—"}, {fmtDateTime(x.opened_at, ctx.company.timezone)}</span><Status tone={x.status === "open" ? "warn" : "neutral"}>{tr(titleCase(x.status))}</Status></div><p className="break-words">{x.reason}</p>{x.resolution && <p className="break-words text-muted">{x.resolution}</p>}
            {x.status === "open" && ctx.has("approve", "royalties") && <form className="space-y-1"><input type="hidden" name="id" value={id} /><input type="hidden" name="dispute_id" value={x.id} /><Field label={tr("How it was settled")} name="resolution" required /><div className="flex flex-wrap gap-1"><button formAction={upholdDispute} className="min-h-touch rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("Partner was right")}</button><button formAction={rejectDispute} className="min-h-touch rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("Statement stands")}</button></div></form>}</li>)}</ul>}
          {ctx.has("create", "royalties") && !d.disputes.some((x) => x.status === "open") && <form action={openDispute} className="mt-1.5 space-y-1.5 border-t border-line pt-1.5"><input type="hidden" name="id" value={id} /><TextArea label={tr("What the partner disagrees with")} name="reason" rows={2} required /><SubmitButton variant="secondary">{tr("Record dispute")}</SubmitButton></form>}</Panel>}
      </div>
    </>
  );
}
