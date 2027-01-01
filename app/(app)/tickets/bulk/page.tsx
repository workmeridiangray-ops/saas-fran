import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { idsOf, safeBack } from "@/lib/bulk";
import { memberOptions } from "@/lib/data/pickers";
import { Flash } from "@/components/ui/flash";
import { BulkPage } from "@/components/ui/BulkPage";
import { Field } from "@/components/ui/fields";
import { titleCase } from "@/lib/format";
import { changeTickets } from "../actions";

export const generateMetadata = pageTitle("Change several tickets");

export default async function BulkTickets({ searchParams }: { searchParams: Promise<{ id?: string | string[]; back?: string; done?: string; why?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tickets", { action: "edit", module: "tickets", what: tr("changing tickets") }); if (denied) return denied;
  const sp = await searchParams, ids = idsOf(sp.id);
  const d = await asUser(ctx.user.id, async (db) => ({ people: await memberOptions(db, ctx.companyId), rows: await db.q<{ id: string; number: string; title: string; status: string; branch: string | null }>("select t.id, t.number, t.title, t.status, b.name branch from tickets t left join branches b on b.id = t.branch_id where t.company_id = $1 and t.id = any($2) order by t.number", [ctx.companyId, ids]) }));
  return <><Flash err={sp.err} /><BulkPage title={tr("Change several tickets")} back={safeBack(sp.back, "/tickets")} done={sp.done} why={sp.why} action={changeTickets} people={d.people} statuses={["open", "in_progress", "resolved", "closed"].map((s) => [s, tr(titleCase(s))])}
    rows={d.rows.map((r) => ({ id: r.id, title: r.title, note: `${r.number} · ${r.branch ?? "—"} · ${tr(titleCase(r.status))}` }))} extra={<Field label={tr("How they were resolved")} name="resolution" hint={tr("Needed when you resolve or close them. It's written on each one.")} />} /></>;
}
