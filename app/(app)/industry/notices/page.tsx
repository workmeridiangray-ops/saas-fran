import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { gate } from "../data";
import { addNotice, answerNotice, closeNotice } from "../actions";
import { Field, FormCard, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, StateMessage, Status } from "@/components/ui";
import { fmtDate, fmtDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("Product notices");
const KIND: Record<string, string> = { recall: "Recall: remove from sale", compliance: "Compliance check", price: "Price change" };
interface Part { id: string; name: string; at: string | null; qty: string | null; note: string | null }
export default async function Notices({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const { ctx, denied } = await gate("product notices"); if (denied) return denied; const { ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({ central: (await db.one<{ c: boolean }>("select app.has_perm($1,'industry','edit') c", [ctx.companyId]))!.c,
    rows: await db.q<{ id: string; title: string; details: string; kind: string; due_on: string; closed: boolean; late: boolean; parts: Part[] }>("select n.id, n.title, n.details, n.kind, n.due_on, n.closed, n.due_on < app.today(n.company_id) late, (select coalesce(json_agg(json_build_object('id', b.id, 'name', b.name, 'at', a.done_at, 'qty', a.qty_removed, 'note', a.note) order by a.done_at nulls first, b.name), '[]') from public.industry_branches($1) b left join notice_answers a on a.notice_id = n.id and a.branch_id = b.id where b.status in ('active','opening')) parts from product_notices n where n.company_id = $1 order by n.closed, n.created_at desc limit 50", [ctx.companyId]) }));
  return (
    <><nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/industry" className="text-brand underline">{tr("Industry tools")}</Link> / {tr("Product notices")}</nav><PageHeader title={tr("Product notices")} description={tr("Every branch must answer. You can see at a glance who hasn't.")} /><Flash ok={ok} err={err} />
      {d.rows.length === 0 ? <StateMessage title={tr("No notices")}>{tr("Send one when a product must be checked, repriced or taken off sale.")}</StateMessage> : <ul className="space-y-2">{d.rows.map((n) => { const left = n.parts.filter((p) => !p.at); return <li key={n.id} className="rounded-lg border border-line bg-surface p-3"><div className="flex flex-wrap items-start justify-between gap-2"><span><span className="font-semibold">{n.title}</span><span className="block text-xs text-muted">{tr("{0} · answer by {1}", tr(KIND[n.kind]), fmtDate(n.due_on))}</span></span><Status tone={n.closed ? "neutral" : left.length === 0 ? "ok" : n.late ? "danger" : "warn"}>{n.closed ? tr("Closed") : tr("{0} of {1} answered", n.parts.length - left.length, n.parts.length)}</Status></div>{n.details && <p className="mt-1 whitespace-pre-line text-sm">{n.details}</p>}
        <ul className="mt-2 divide-y divide-line border-t border-line">{n.parts.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm"><span className="font-medium">{p.name}</span>{p.at ? <span className="text-muted">{tr("Done {0}{1}{2}", fmtDateTime(p.at, ctx.company.timezone), p.qty !== null ? tr(" · {0} removed", Number(p.qty)) : "", p.note ? ` · ${p.note}` : "")}</span> : n.closed ? <span className="text-danger">{tr("Never answered")}</span> : ctx.has("create", "industry") ? <form action={answerNotice} className="flex flex-wrap items-end gap-1"><input type="hidden" name="notice_id" value={n.id} /><input type="hidden" name="branch_id" value={p.id} />{n.kind === "recall" && <input name="qty" type="number" min="0" step="0.001" aria-label={tr("Quantity removed at {0}", p.name)} placeholder={tr("Qty removed")} className="num min-h-touch w-28 rounded-md border border-line-strong bg-surface px-1 text-sm" />}<input name="note" aria-label={tr("Note from {0}", p.name)} placeholder={tr("Note")} className="min-h-touch rounded-md border border-line-strong bg-surface px-1 text-sm" /><SubmitButton variant="secondary" pending="…">{tr("Done at {0}", p.name)}</SubmitButton></form> : <Status tone="warn">{tr("Waiting")}</Status>}</li>)}</ul>
        {d.central && !n.closed && <form action={closeNotice} className="mt-1"><input type="hidden" name="id" value={n.id} /><SubmitButton variant="secondary" pending="…">{tr("Close notice")}</SubmitButton></form>}</li>; })}</ul>}
      {d.central && <FormCard title={tr("Send a notice")} className="mt-3"><form action={addNotice} className="space-y-2"><Field label={tr("Title")} name="title" required maxLength={200} /><div className="grid gap-2 sm:grid-cols-2"><Select label={tr("Kind")} name="kind" options={Object.entries(KIND).map(([value, label]) => ({ value, label: tr(label) }))} /><Field label={tr("Answer by")} name="due_on" type="date" required /></div><TextArea label={tr("What to do")} name="details" rows={4} hint={tr("Batch numbers, sizes, where to send stock.")} /><SubmitButton pending={tr("Sending…")}>{tr("Send to every branch")}</SubmitButton></form></FormCard>}</>
  );
}
