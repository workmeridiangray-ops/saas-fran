import Link from "next/link";
import { redirect } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { acknowledgeOrder } from "./actions";
import { Flash } from "@/components/ui/flash";
import { SubmitButton } from "@/components/ui/forms";
import { PageHeader, Panel, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDateTime, titleCase } from "@/lib/format";
import { formatMinor } from "@/lib/rules/money";

export const metadata = { title: "My portal" };
type Order = { id: string; company: string; number: string; branch: string; status: string; total_minor: string; created_at: string; acknowledged_at: string | null; supplier_note: string | null };

export default async function Portal({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await requireCtx(); if (!ctx.externalKind) redirect("/");
  const { ok, err } = await searchParams;
  const d = await asUser(ctx.user.id, async (db) => ({
    orders: ctx.externalKind === "supplier" ? await db.q<Order>("select id, company, number, branch, status, total_minor::text, created_at, acknowledged_at, supplier_note from portal_orders()") : [],
    tasks: ctx.externalKind !== "supplier" ? await db.q<{ id: string; title: string; status: string; due_at: string | null }>("select id, title, status, due_at from tasks where status in ('open','in_progress','blocked') order by due_at nulls last, created_at limit 20") : [],
    inspections: ctx.externalKind === "auditor" ? await db.q<{ id: string; branch: string; scheduled_for: string | null; status: string }>("select i.id, b.name branch, i.scheduled_for, i.status from inspections i join branches b on b.id = i.branch_id where i.status in ('scheduled','in_progress') order by i.scheduled_for nulls last limit 20") : [],
  }));
  const kind = ctx.externalKind === "auditor" ? "an auditor" : `a ${ctx.externalKind}`;
  return (
    <>
      <PageHeader title="My portal" description={`You have access to ${ctx.company.name} as ${kind}. You only see the work that involves you.`} />
      <Flash ok={ok} err={err} />
      {ctx.externalKind === "supplier" && (
        <Panel title="Your orders">
          {d.orders.length === 0 ? <p className="text-sm text-muted">No orders yet. New orders appear here as soon as the buyer places them.</p> : (
            <TableWrap label="Orders"><thead><tr><Th>Order</Th><Th>Deliver to</Th><Th>Status</Th><Th num>Total</Th><Th>Placed</Th><Th>Acknowledge</Th></tr></thead>
              <tbody>{d.orders.map((o) => (
                <tr key={o.id}><Td>{o.number}</Td><Td>{o.branch}</Td><Td><Status tone={o.status === "cancelled" ? "neutral" : "info"}>{titleCase(o.status)}</Status></Td>
                  <Td num>{formatMinor(Number(o.total_minor), ctx.company.currency)}</Td><Td>{fmtDateTime(o.created_at, ctx.company.timezone)}</Td>
                  <Td>{o.acknowledged_at ? <span className="text-sm">Acknowledged {fmtDateTime(o.acknowledged_at, ctx.company.timezone)}{o.supplier_note ? ` · “${o.supplier_note}”` : ""}</span>
                    : o.status === "sent" || o.status === "partially_received" ? (
                      <form action={acknowledgeOrder} className="flex items-end gap-1"><input type="hidden" name="id" value={o.id} />
                        <input name="note" aria-label={`Note for order ${o.number}`} placeholder="Delivery note (optional)" maxLength={500} className="min-h-touch w-44 rounded-md border border-line-strong bg-surface px-1 text-sm" />
                        <SubmitButton pending="…">Acknowledge</SubmitButton></form>) : "—"}</Td></tr>))}</tbody></TableWrap>)}
        </Panel>)}
      {ctx.externalKind !== "supplier" && (
        <Panel title="Your open tasks" action={<Link href="/tasks" className="text-sm font-medium text-brand">All tasks</Link>}>
          {d.tasks.length === 0 ? <p className="text-sm text-muted">Nothing is assigned to you right now.</p> : (
            <ul className="divide-y divide-line">{d.tasks.map((t) => <li key={t.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><Link href={`/tasks/${t.id}`} className="font-medium text-brand">{t.title}</Link><span className="text-xs text-muted">{t.due_at ? `due ${fmtDateTime(t.due_at, ctx.company.timezone)}` : titleCase(t.status)}</span></li>)}</ul>)}
        </Panel>)}
      {ctx.externalKind === "auditor" && (
        <div className="mt-3"><Panel title="Inspections to do" action={<Link href="/inspections" className="text-sm font-medium text-brand">All inspections</Link>}>
          {d.inspections.length === 0 ? <p className="text-sm text-muted">No inspections are scheduled for you.</p> : (
            <ul className="divide-y divide-line">{d.inspections.map((i) => <li key={i.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><Link href={`/inspections/${i.id}`} className="font-medium text-brand">{i.branch}</Link><span className="text-xs text-muted">{i.scheduled_for ? `scheduled ${i.scheduled_for.slice(0, 10)}` : titleCase(i.status)}</span></li>)}</ul>)}
        </Panel></div>)}
    </>
  );
}
