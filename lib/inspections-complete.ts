import type { Db } from "@/lib/db";
import { fail } from "@/lib/flash";
import { scoreInspection, severityOf, type Answer, type TemplateItem } from "@/lib/rules/inspection";

export interface Completion { answers: Record<string, unknown>; comments: Record<string, unknown> }
export interface OfflineMark { clientKey: string; performedAt: Date }
export type Outcome = { kind: "done"; score: number; findings: Record<string, string> } | { kind: "repeat"; score: number; findings: Record<string, string> } | { kind: "conflict"; by: string; at: string };

/** The one way an inspection is completed, online or from a device that was offline. Runs as the person; throws a readable problem. */
export async function completeAs(db: Db, me: { userId: string; companyId: string; mayApprove: boolean }, id: string, input: Completion, offline?: OfflineMark): Promise<Outcome> {
  const ins = await db.one<{ status: string; inspector_id: string; branch_id: string; client_key: string | null; score: string | null; completed_at: string | null; items: TemplateItem[] }>(
    "select i.status, i.inspector_id, i.branch_id, i.client_key, i.score, i.completed_at, t.items from inspections i join inspection_templates t on t.id = i.template_id where i.id = $1 and i.company_id = $2 for update of i", [id, me.companyId]);
  if (!ins) return fail("That inspection wasn't found.");
  const raised = async () => Object.fromEntries((await db.q<{ item_id: string; id: string }>("select item_id, id from findings where inspection_id = $1", [id])).map((f) => [f.item_id, f.id]));
  if (ins.status !== "scheduled") {
    if (offline && ins.client_key === offline.clientKey) return { kind: "repeat", score: Number(ins.score), findings: await raised() };
    if (offline) { const who = await db.one<{ n: string }>("select coalesce(nullif(p.display_name,''), p.email) n from audit_log a join profiles p on p.id = a.actor where a.table_name = 'inspections' and a.row_id = $1 order by a.id desc limit 1", [id]).catch(() => null); return { kind: "conflict", by: who?.n ?? "someone else", at: ins.completed_at ? new Date(ins.completed_at).toISOString() : "" }; }
    return fail(ins.status === "completed" ? "This inspection was already completed." : "This inspection was cancelled.");
  }
  if (ins.inspector_id !== me.userId && !me.mayApprove) fail("Only the assigned inspector can complete it.");
  const answers: Record<string, Answer> = {}, comments: Record<string, string> = {};
  for (const it of ins.items) { const a = input.answers[it.id]; if (a === "pass" || a === "fail" || a === "na") answers[it.id] = a; comments[it.id] = String(input.comments[it.id] ?? "").trim().slice(0, 2000); }
  const r = scoreInspection(ins.items, answers);
  if (r.unanswered.length) fail(`Answer every item. Still open: ${ins.items.filter((i) => r.unanswered.includes(i.id)).map((i) => i.text).join("; ")}.`);
  const noComment = r.failed.filter((i) => comments[i.id]!.length < 3);
  if (noComment.length) fail(`Say what you found for each failed item: ${noComment.map((i) => i.text).join("; ")}.`);
  await db.q("update inspections set status='completed', completed_at=now(), answers=$2, score=$3, critical_failed=$4, client_key=$5, performed_at=$6, offline=$7 where id=$1",
    [id, JSON.stringify({ answers, comments }), r.score, r.criticalFailed, offline?.clientKey ?? null, offline?.performedAt ?? null, !!offline]);
  for (const it of r.failed) await db.q("insert into findings(company_id, inspection_id, branch_id, item_id, text, severity, comment) values ($1,$2,$3,$4,$5,$6,$7)", [me.companyId, id, ins.branch_id, it.id, it.text, severityOf(it), comments[it.id]]);
  return { kind: "done", score: r.score, findings: await raised() };
}
