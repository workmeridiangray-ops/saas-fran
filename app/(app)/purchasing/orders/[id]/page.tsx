import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { approveInvoice, payInvoice, receiveGoods, rejectInvoice, returnCredited, returnGoods, returnReplaced } from "../../actions";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Field, Select } from "@/components/ui/fields";
import { Alert, ButtonLink, PageHeader, Panel, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, fmtDateTime, titleCase } from "@/lib/format";

const TONE: Record<string, Tone> = { sent: "info", partially_received: "warn", received: "ok", cancelled: "neutral" };

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "purchasing", { module: "purchasing", what: tr("purchasing") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const o = await db.one<{ id: string; number: string; status: string; total_minor: string; created_at: string; branch: string; supplier: string; requisition_id: string; acknowledged_at: string | null; supplier_note: string | null; expected_on: string | null }>("select o.*, b.name branch, s.name supplier from purchase_orders o join branches b on b.id = o.branch_id join suppliers s on s.id = o.supplier_id where o.id = $1", [id]);
    if (!o) return null;
    return { o, match: (await db.one<{ received_minor: string; approved_minor: string }>("select * from public.order_match($1)", [id]))!,
      bills: await db.q<{ id: string; number: string; amount_minor: string; invoice_date: string; note: string; status: string; decision_note: string | null; files: { id: string; filename: string }[] | null }>("select i.*, (select json_agg(json_build_object('id', a.id, 'filename', a.filename)) from attachments a where a.subject_table = 'supplier_invoices' and a.subject_id = i.id) files from supplier_invoices i where i.po_id = $1 order by i.created_at", [id]),
      lines: await db.q<{ id: string; name: string; qty_ordered: string; qty_received: string; unit_price_minor: string }>("select l.id, i.name, l.qty_ordered, l.qty_received, l.unit_price_minor from po_lines l join catalog_items i on i.id = l.item_id where l.po_id = $1 order by i.name", [id]),
      returns: await db.q<{ id: string; number: string; line: string; item: string; qty: string; value_minor: string; reason: string; status: string; supplier_ref: string; created_at: string }>("select r.id, r.number, r.po_line_id line, i.name item, r.qty, r.value_minor, r.reason, r.status, r.supplier_ref, r.created_at from supplier_returns r join po_lines l on l.id = r.po_line_id join catalog_items i on i.id = l.item_id where r.po_id = $1 order by r.created_at desc", [id]),
      receipts: await db.q<{ id: string; created_at: string; who: string | null; note: string }>("select g.id, g.created_at, g.note, coalesce(nullif(p.display_name,''), p.email) who from goods_receipts g left join profiles p on p.id = g.received_by where g.po_id = $1 order by g.created_at", [id]),
      discrepancies: await db.q<{ name: string; qty_rejected: string; discrepancy_note: string; created_at: string }>("select i.name, rl.qty_rejected, rl.discrepancy_note, g.created_at from receipt_lines rl join goods_receipts g on g.id = rl.receipt_id join po_lines l on l.id = rl.po_line_id join catalog_items i on i.id = l.item_id where g.po_id = $1 and rl.qty_rejected > 0", [id]) };
  });
  if (!d) notFound(); const { o } = d; const money = (n: number | string) => formatMinor(Number(n), ctx.company.currency);
  const canReturn = d.lines.map((l) => ({ id: l.id, name: l.name, left: Number(l.qty_received) - d.returns.filter((r) => r.line === l.id && r.status !== "replaced").reduce((n, r) => n + Number(r.qty), 0) })).filter((l) => l.left > 0);
  const open = o.status === "sent" || o.status === "partially_received";
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/purchasing?tab=orders" className="text-brand underline">{tr("Orders")}</Link> / {o.number}</nav>
      <PageHeader title={o.number} description={tr("{0} → {1} · {2} · ordered {3}", o.supplier, o.branch, money(o.total_minor), fmtDateTime(o.created_at, ctx.company.timezone))} actions={<><ButtonLink href={`/print/order/${id}`}>{tr("Print or save as PDF")}</ButtonLink><Status tone={TONE[o.status] ?? "neutral"}>{tr(titleCase(o.status))}</Status></>} />
      <Flash ok={ok} err={err} />
      {d.discrepancies.length > 0 && <div className="mb-2 max-w-prose"><Alert tone="warn" title={tr("Discrepancies recorded")}><ul className="list-disc pl-3">{d.discrepancies.map((x, i) => <li key={i}>{tr("{0}: {1} rejected, {2}", x.name, Number(x.qty_rejected), x.discrepancy_note)}</li>)}</ul></Alert></div>}
      {(o.acknowledged_at || o.expected_on) && <p className="mb-2 text-sm">{o.acknowledged_at && <>{tr("Supplier acknowledged {0}{1}.", fmtDateTime(o.acknowledged_at, ctx.company.timezone), o.supplier_note ? `: “${o.supplier_note}”` : "")} </>}{o.expected_on && <>{tr("Delivery expected")} <span className="font-medium">{fmtDate(o.expected_on)}</span>.</>}</p>}
      {open && ctx.has("create", "purchasing") ? (
        <form action={receiveGoods} className="space-y-2"><input type="hidden" name="po_id" value={id} />
          <TableWrap label={tr("Goods receipt")}><caption className="sr-only">{tr("Enter what arrived. Leave a line blank if nothing arrived for it.")}</caption>
            <thead><tr><Th>{tr("Item")}</Th><Th num>{tr("Ordered")}</Th><Th num>{tr("Already received")}</Th><Th num>{tr("Arrived now")}</Th><Th num>{tr("Rejected")}</Th><Th>{tr("Reason if rejected")}</Th></tr></thead>
            <tbody>{d.lines.map((l) => { const left = Number(l.qty_ordered) - Number(l.qty_received); return (
              <tr key={l.id}><Td>{l.name}</Td><Td num>{Number(l.qty_ordered)}</Td><Td num>{Number(l.qty_received)}</Td>
                <Td num>{left > 0 ? <input aria-label={tr("Arrived now: {0}", l.name)} name={`recv:${l.id}`} type="number" min="0" max={left} step="0.001" className="num min-h-touch w-[6rem] rounded-md border border-line-strong bg-surface px-1.5 text-sm" /> : <Status tone="ok">{tr("Complete")}</Status>}</Td>
                <Td num>{left > 0 && <input aria-label={tr("Rejected: {0}", l.name)} name={`rej:${l.id}`} type="number" min="0" step="0.001" className="num min-h-touch w-[6rem] rounded-md border border-line-strong bg-surface px-1.5 text-sm" />}</Td>
                <Td>{left > 0 && <input aria-label={tr("Reason: {0}", l.name)} name={`note:${l.id}`} placeholder={tr("Damaged, wrong item…")} className="min-h-touch w-full rounded-md border border-line-strong bg-surface px-1.5 text-sm" />}</Td></tr>); })}</tbody></TableWrap>
          <div className="max-w-form"><Field label={tr("Delivery note")} name="note" /></div>
          <SubmitButton pending={tr("Recording…")}>{tr("Record receipt")}</SubmitButton></form>
      ) : (
        <TableWrap label={tr("Order lines")}><thead><tr><Th>{tr("Item")}</Th><Th num>{tr("Ordered")}</Th><Th num>{tr("Received")}</Th><Th num>{tr("Unit price")}</Th></tr></thead><tbody>{d.lines.map((l) => <tr key={l.id}><Td>{l.name}</Td><Td num>{Number(l.qty_ordered)}</Td><Td num>{Number(l.qty_received)}</Td><Td num>{money(l.unit_price_minor)}</Td></tr>)}</tbody></TableWrap>)}
      {d.bills.length > 0 && <div className="mt-3 max-w-prose"><Panel title={tr("Supplier invoices")}><p className="mb-1 text-sm text-muted">{tr("Goods accepted so far: {0}. Already approved: {1}.", money(d.match.received_minor), money(d.match.approved_minor))}</p>
        <ul className="divide-y divide-line">{d.bills.map((i) => { const over = i.status === "submitted" && Number(d.match.approved_minor) + Number(i.amount_minor) > Number(d.match.received_minor); return <li key={i.id} className="space-y-1 py-2 text-sm"><div className="flex items-center justify-between gap-2"><span><span className="font-medium">{i.number}</span> · {money(i.amount_minor)} · {fmtDate(i.invoice_date)}{i.note && <span className="block text-muted">{i.note}</span>}</span><Status tone={i.status === "submitted" ? "warn" : i.status === "rejected" ? "danger" : "ok"}>{i.status === "submitted" ? tr("To decide") : tr(titleCase(i.status))}</Status></div>
          {i.files?.map((x) => <a key={x.id} className="block text-brand underline" href={`/api/files/${x.id}`}>{x.filename}</a>)}{i.decision_note && <p className="text-muted">{i.decision_note}</p>}
          {over && <p className="text-warn">{tr("This is more than the goods received so far, so it can't be approved yet.")}</p>}
          {ctx.has("approve", "purchasing") && i.status === "submitted" && <form className="flex flex-wrap items-end gap-1"><input type="hidden" name="id" value={i.id} /><input type="hidden" name="po_id" value={id} /><input name="note" aria-label={tr("Note about invoice {0}", i.number)} placeholder={tr("Note (needed to send back)")} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm" />{!over && <button formAction={approveInvoice} className="min-h-touch rounded-md bg-brand px-3 text-sm font-medium text-white">{tr("Approve")}</button>}<button formAction={rejectInvoice} className="min-h-touch rounded-md border border-danger px-3 text-sm font-medium text-danger">{tr("Send back")}</button></form>}
          {ctx.has("approve", "purchasing") && i.status === "approved" && <form action={payInvoice}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="po_id" value={id} /><SubmitButton variant="secondary" pending="…">{tr("Mark paid")}</SubmitButton></form>}</li>; })}</ul></Panel></div>}
      {(d.returns.length > 0 || (canReturn.length > 0 && ctx.has("create", "purchasing"))) && <div className="mt-3 max-w-prose"><Panel title={tr("Returns to the supplier")}>
        {d.returns.length > 0 && <ul className="divide-y divide-line">{d.returns.map((r) => <li key={r.id} className="space-y-1 py-1 text-sm"><div className="flex flex-wrap items-center justify-between gap-1"><span><span className="font-medium">{r.number}</span> · {Number(r.qty)} × {r.item} · {money(r.value_minor)}</span><Status tone={r.status === "sent" ? "warn" : "ok"}>{r.status === "sent" ? tr("Waiting for the supplier") : tr(titleCase(r.status))}</Status></div>
          <p className="break-words text-muted">{fmtDate(r.created_at, ctx.company.timezone)} · {r.reason}{r.supplier_ref && ` · ${r.supplier_ref}`}</p>
          {r.status === "sent" && ctx.has("create", "purchasing") && <form className="flex flex-wrap items-end gap-1"><input type="hidden" name="po_id" value={id} /><input type="hidden" name="id" value={r.id} /><Field label={tr("Supplier's reference")} name="ref" maxLength={120} /><button formAction={returnCredited} className="min-h-touch rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("They credited it")}</button><button formAction={returnReplaced} className="min-h-touch rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("They replaced it")}</button></form>}</li>)}</ul>}
        {canReturn.length > 0 && ctx.has("create", "purchasing") && <details className="mt-1"><summary className="min-h-touch cursor-pointer py-1 text-sm font-medium text-brand">{tr("Send goods back")}</summary><form action={returnGoods} className="space-y-1.5"><input type="hidden" name="po_id" value={id} /><Select label={tr("Item")} name="line" options={canReturn.map((l) => ({ value: l.id, label: tr("{0} (up to {1})", l.name, l.left) }))} /><Field label={tr("How many")} name="qty" inputMode="decimal" required /><Field label={tr("Why they're going back")} name="reason" required maxLength={500} /><p className="text-xs text-muted">{tr("They leave the branch's stock, and the supplier can't be paid for them unless they're replaced.")}</p><SubmitButton variant="secondary">{tr("Record return")}</SubmitButton></form></details>}</Panel></div>}
      <div className="mt-3 max-w-prose"><Panel title={tr("Receipts")}>{d.receipts.length === 0 ? <p className="text-sm text-muted">{tr("Nothing received yet.")}</p> : <ul className="space-y-0.5 text-sm">{d.receipts.map((g) => <li key={g.id}>{fmtDateTime(g.created_at, ctx.company.timezone)} · {g.who ?? "—"}{g.note ? ` — ${g.note}` : ""}</li>)}</ul>}</Panel></div>
    </>
  );
}
