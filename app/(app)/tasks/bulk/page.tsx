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
import { changeTasks } from "../actions";

export const generateMetadata = pageTitle("Change several tasks");

export default async function BulkTasks({ searchParams }: { searchParams: Promise<{ id?: string | string[]; back?: string; done?: string; why?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "tasks", { action: "edit", module: "tasks", what: tr("changing tasks") }); if (denied) return denied;
  const sp = await searchParams, ids = idsOf(sp.id);
  const d = await asUser(ctx.user.id, async (db) => ({ people: await memberOptions(db, ctx.companyId), rows: await db.q<{ id: string; title: string; status: string; branch: string | null }>("select t.id, t.title, t.status, b.name branch from tasks t left join branches b on b.id = t.branch_id where t.company_id = $1 and t.id = any($2) order by t.title", [ctx.companyId, ids]) }));
  return <><Flash err={sp.err} /><BulkPage title={tr("Change several tasks")} back={safeBack(sp.back, "/tasks")} done={sp.done} why={sp.why} action={changeTasks} people={d.people} statuses={["open", "in_progress", "blocked", "done", "cancelled"].map((s) => [s, tr(titleCase(s))])}
    rows={d.rows.map((r) => ({ id: r.id, title: r.title, note: `${r.branch ?? tr("Company")} · ${tr(titleCase(r.status))}` }))} extra={<Field label={tr("New due date and time")} name="due" type="datetime-local" hint={tr("In each branch's own time zone. Leave blank to keep the dates they have.")} />} /></>;
}
