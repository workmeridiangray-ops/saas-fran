import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { cancelTransfer, countStock, receiveTransfer, setReorder, transferStock, useStock } from "./actions";
import { branchOptions } from "@/lib/data/pickers";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDateTime, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Stock");

export default async function Stock({ searchParams }: { searchParams: Promise<{ branch?: string; tab?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "inventory", { module: "stock", what: tr("stock") }); if (denied) return denied;
  const { branch = "", tab = "levels", ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({
    places: ctx.has("create", "inventory") ? await db.q<{ id: string; name: string }>("select id, name from public.transfer_places($1)", [ctx.companyId]) : [],
    waiting: (await db.one<{ n: number }>("select count(*)::int n from stock_transfers where company_id = $1 and status = 'on_the_way'", [ctx.companyId]))!.n,
    transfers: tab === "transfers" ? await db.q<{ id: string; status: string; from_id: string; to_id: string; from: string | null; to: string | null; item: string; unit: string; qty: string; received: string | null; note: string; closed_note: string; sent_at: string; closed_at: string | null; who: string | null; closer: string | null; may_receive: boolean; may_cancel: boolean }>(
      `select x.id, x.status, x.from_branch from_id, x.to_branch to_id, app.branch_name(x.company_id, x.from_branch) "from", app.branch_name(x.company_id, x.to_branch) "to", i.name item, i.unit, x.qty, x.received_qty received, x.note, x.closed_note, x.sent_at, x.closed_at, coalesce(nullif(p.display_name,''), p.email) who, coalesce(nullif(q.display_name,''), q.email) closer,
          app.has_perm(x.company_id, 'inventory', 'create', null, null, x.to_branch) may_receive, app.has_perm(x.company_id, 'inventory', 'create', null, null, x.from_branch) may_cancel
         from stock_transfers x join catalog_items i on i.id = x.item_id left join profiles p on p.id = x.sent_by left join profiles q on q.id = x.closed_by
        where x.company_id = $1 and ($2 = '' or x.from_branch::text = $2 or x.to_branch::text = $2) order by x.status <> 'on_the_way', x.sent_at desc limit 200`, [ctx.companyId, branch]) : [],
    branches: await branchOptions(db, ctx.companyId),
    items: await db.q<{ id: string; name: string; sku: string; unit: string }>("select id, name, sku, unit from catalog_items where company_id = $1 and status = 'active' order by name", [ctx.companyId]),
    levels: tab === "levels" ? await db.q<{ branch_id: string; branch: string; item_id: string; item: string; sku: string; unit: string; qty: string; point: string | null }>(
      `select b.id branch_id, b.name branch, i.id item_id, i.name item, i.sku, i.unit, coalesce(l.qty, 0) qty, r.reorder_point point
         from branches b cross join catalog_items i left join stock_levels l on l.branch_id = b.id and l.item_id = i.id left join stock_reorder r on r.branch_id = b.id and r.item_id = i.id
        where b.company_id = $1 and b.status <> 'closed' and i.status = 'active' and ($2 = '' or b.id::text = $2) and (l.qty is not null or r.reorder_point is not null)
        order by (coalesce(l.qty, 0) <= coalesce(r.reorder_point, -1)) desc, b.name, i.name`, [ctx.companyId, branch]) : [],
    moves: tab === "moves" ? await db.q<{ id: string; created_at: string; branch: string; item: string; qty: string; kind: string; note: string; ref: string | null; who: string | null }>(
      `select m.id, m.created_at, b.name branch, i.name item, m.qty, m.kind, m.note, m.ref, coalesce(nullif(p.display_name,''), p.email) who from stock_movements m join branches b on b.id = m.branch_id join catalog_items i on i.id = m.item_id left join profiles p on p.id = m.created_by
        where m.company_id = $1 and ($2 = '' or m.branch_id::text = $2) order by m.id desc limit 200`, [ctx.companyId, branch]) : [],
  }));
  const canWrite = ctx.has("create", "inventory"); const brOpts = d.branches.map((b) => ({ value: b.id, label: b.name })); const itOpts = d.items.map((i) => ({ value: i.id, label: `${i.name} (${i.sku})` }));
  const tabLink = (k: string, l: string) => <Link key={k} href={`/stock?tab=${k}${branch ? `&branch=${branch}` : ""}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${tab === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  return (
    <>
      <PageHeader title={tr("Stock")} description={tr("What each branch holds, from goods received, use, wastage, transfers and counts. The level is always the sum of what was recorded, and it can't go below zero.")} actions={ctx.has("create", "inventory") ? <ButtonLink href="/import?kind=counts">{tr("Import counts")}</ButtonLink> : undefined} />
      <Flash ok={ok} err={err} />
      <form className="mb-2 flex flex-wrap items-end gap-1.5" role="search" aria-label={tr("Choose branch")}><input type="hidden" name="tab" value={tab} />
        <Select label={tr("Branch")} name="branch" defaultValue={branch} placeholder={tr("All branches")} options={brOpts} /><button className="inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("Show")}</button></form>
      <div className="mb-2 flex gap-1">{tabLink("levels", tr("Levels"))}{tabLink("transfers", d.waiting > 0 ? tr("Transfers ({0} on the way)", d.waiting) : tr("Transfers"))}{tabLink("moves", tr("Movements"))}</div>
      {tab === "levels" && (d.levels.length === 0 ? <StateMessage title={tr("No stock recorded yet")}>{tr("Receive goods against a purchase order, or set a reorder point below, and items appear here.")}</StateMessage> : (
        <TableWrap label={tr("Stock levels")}><thead><tr><Th>{tr("Branch")}</Th><Th>{tr("Item")}</Th><Th num>{tr("On hand")}</Th><Th num>{tr("Reorder at")}</Th><Th>{tr("Status")}</Th></tr></thead>
          <tbody>{d.levels.map((l) => { const q = Number(l.qty), p = l.point === null ? null : Number(l.point); return <tr key={l.branch_id + l.item_id}><Td>{l.branch}</Td><Td>{l.item}<span className="block text-xs text-muted">{l.sku}</span></Td><Td num>{q} {l.unit}</Td><Td num>{p ?? "—"}</Td>
            <Td>{q <= 0 ? <Status tone="danger">{tr("Out of stock")}</Status> : p !== null && q <= p ? <Status tone="warn">{tr("Reorder now")}</Status> : <Status tone="ok">{tr("OK")}</Status>}</Td></tr>; })}</tbody></TableWrap>))}
      {tab === "transfers" && (d.transfers.length === 0 ? <StateMessage title={tr("No transfers yet")}>{tr("Send stock to another branch from the Levels tab. It's listed here until that branch says what arrived.")}</StateMessage> : (
        <ul aria-label={tr("Transfers")} className="grid gap-2 lg:grid-cols-2">{d.transfers.map((x) => { const sent = Number(x.qty), got = x.received === null ? null : Number(x.received), what = `${x.item}, ${x.from ?? "—"} → ${x.to ?? "—"}`; return (
          <li key={x.id} className="rounded-lg border border-line bg-surface p-2 shadow-raised"><div className="flex flex-wrap items-start justify-between gap-1"><p className="text-sm font-semibold">{sent} {x.unit} · {x.item}</p>{x.status === "on_the_way" ? <Status tone="info">{tr("On the way")}</Status> : x.status === "cancelled" ? <Status tone="neutral">{tr("Cancelled")}</Status> : <Status tone={got! < sent ? "warn" : "ok"}>{got! < sent ? tr("{0} of {1} arrived", got, sent) : tr("Arrived")}</Status>}</div>
            <p className="text-sm">{x.from ?? "—"} → {x.to ?? "—"}</p><p className="text-xs text-muted">{tr("Sent")} {fmtDateTime(x.sent_at, ctx.company.timezone)} · {x.who ?? "—"}{x.note && ` · ${x.note}`}</p>{x.closed_at && <p className="text-xs text-muted">{x.status === "cancelled" ? tr("Cancelled") : tr("Arrived")} {fmtDateTime(x.closed_at, ctx.company.timezone)} · {x.closer ?? "—"}{x.closed_note && ` · ${x.closed_note}`}</p>}
            {x.status === "on_the_way" && (!x.may_receive && !x.may_cancel ? <p className="mt-1 text-sm text-muted">{tr("Waiting for the branch")}</p> : <div className="mt-1 border-t border-line pt-1">
              {x.may_receive && <details><summary className="inline-flex min-h-touch cursor-pointer items-center text-sm font-medium text-brand">{tr("Receive")}<span className="sr-only">: {what}</span></summary><form action={receiveTransfer} className="space-y-1.5 pb-1"><input type="hidden" name="id" value={x.id} /><Field label={tr("How many arrived")} name="qty" inputMode="decimal" defaultValue={String(sent)} required /><Field label={tr("If some are missing, what happened")} name="note" maxLength={500} /><SubmitButton pending={tr("Saving…")}>{tr("Add to stock")}</SubmitButton></form></details>}
              {x.may_cancel && <details><summary className="inline-flex min-h-touch cursor-pointer items-center text-sm font-medium text-brand">{tr("Cancel transfer")}<span className="sr-only">: {what}</span></summary><form action={cancelTransfer} className="space-y-1.5 pb-1"><input type="hidden" name="id" value={x.id} /><Field label={tr("Why")} name="note" required maxLength={500} /><SubmitButton variant="secondary" pending={tr("Saving…")}>{tr("Put it back in stock")}</SubmitButton></form></details>}</div>)}
          </li>); })}</ul>))}
      {tab === "moves" && (d.moves.length === 0 ? <StateMessage title={tr("No movements yet")}>{tr("Every receipt, use, transfer and count is listed here and can't be altered.")}</StateMessage> : (
        <TableWrap label={tr("Stock movements")}><thead><tr><Th>{tr("When")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Item")}</Th><Th num>{tr("Change")}</Th><Th>{tr("Type")}</Th><Th>{tr("Note")}</Th><Th>{tr("By")}</Th></tr></thead>
          <tbody>{d.moves.map((m) => <tr key={m.id}><Td>{fmtDateTime(m.created_at, ctx.company.timezone)}</Td><Td>{m.branch}</Td><Td>{m.item}</Td><Td num>{Number(m.qty) > 0 ? "+" : ""}{Number(m.qty)}</Td><Td>{tr(titleCase(m.kind))}{m.ref ? ` · ${m.ref}` : ""}</Td><Td>{m.note || "—"}</Td><Td>{m.who ?? tr("System")}</Td></tr>)}</tbody></TableWrap>))}
      {canWrite && d.items.length > 0 && d.branches.length > 0 && tab === "levels" && (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <FormCard title={tr("Record use or wastage")}><form action={useStock} className="space-y-2"><Select label={tr("Branch")} name="branch_id" options={brOpts} /><Select label={tr("Item")} name="item_id" options={itOpts} />
            <div className="grid grid-cols-2 gap-2"><Field label={tr("Quantity")} name="qty" inputMode="decimal" required /><Select label={tr("Type")} name="kind" options={[{ value: "issue", label: tr("Used") }, { value: "wastage", label: tr("Wasted") }]} /></div><Field label={tr("Note (required for wastage)")} name="note" /><SubmitButton pending={tr("Recording…")}>{tr("Record¦do")}</SubmitButton></form></FormCard>
          <FormCard title={tr("Transfer between branches")}><form action={transferStock} className="space-y-2"><div className="grid grid-cols-2 gap-2"><Select label={tr("From")} name="from" options={brOpts} /><Select label={tr("To")} name="to" options={d.places.map((b) => ({ value: b.id, label: b.name }))} /></div><Select label={tr("Item")} name="item_id" options={itOpts} /><Field label={tr("Quantity")} name="qty" inputMode="decimal" required /><Field label={tr("Note")} name="note" /><p className="text-xs text-muted">{tr("It leaves this branch now, and joins the other one when they say it arrived.")}</p><SubmitButton pending={tr("Sending…")}>{tr("Send stock")}</SubmitButton></form></FormCard>
          <FormCard title={tr("Stock count")}><form action={countStock} className="space-y-2"><Select label={tr("Branch")} name="branch_id" options={brOpts} /><Select label={tr("Item")} name="item_id" options={itOpts} /><Field label={tr("Quantity counted")} name="counted" inputMode="decimal" required /><Field label={tr("Reason for any difference")} name="note" /><SubmitButton pending={tr("Recording…")}>{tr("Record count")}</SubmitButton></form></FormCard>
          <FormCard title={tr("Reorder point")}><form action={setReorder} className="space-y-2"><Select label={tr("Branch")} name="branch_id" options={brOpts} /><Select label={tr("Item")} name="item_id" options={itOpts} /><Field label={tr("Warn when on hand falls to")} name="point" inputMode="decimal" required /><SubmitButton pending={tr("Saving…")}>{tr("Save")}</SubmitButton></form></FormCard>
        </div>)}
    </>
  );
}
