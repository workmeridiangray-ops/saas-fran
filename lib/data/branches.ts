import type { Db } from "@/lib/db";
import type { BranchSnapshot } from "@/lib/rules/branch-closure";

/** Real counts for the closure review. Integrations belong to the company rather than to a branch, so there are none to count. */
export async function loadClosureSnapshot(db: Db, companyId: string, branchId: string): Promise<BranchSnapshot> {
  const n = async (sql: string) => Number((await db.one<{ n: string }>(sql, [companyId, branchId]))!.n);
  // Only people limited to this branch are affected. Someone scoped to several branches keeps the others.
  const users = await db.q<{ user_id: string; name: string; others: boolean }>("select user_id, name, keeps_other_branches as others from public.branch_people($1, $2)", [companyId, branchId]);
  return {
    pendingOrders: await n("select count(*) n from purchase_orders where company_id=$1 and branch_id=$2 and status in ('sent','partially_received')"),
    stockUnitsOnHand: await n("select (select count(*) from (select item_id from stock_movements where company_id=$1 and branch_id=$2 group by item_id having sum(qty) <> 0) k) + (select count(*) from stock_transfers where company_id=$1 and $2 in (from_branch, to_branch) and status = 'on_the_way') n"),
    openDuesMinor: Number((await db.one<{ n: string }>(
      `select coalesce(sum(app.statement_outstanding(s.id)),0) n from statements s where s.company_id=$1 and s.branch_id=$2 and s.status='issued'`, [companyId, branchId]))!.n),
    assetsAssigned: await n("select count(*) n from assets where company_id=$1 and branch_id=$2 and status <> 'disposed'"),
    activeIntegrations: 0,
    openTasks: await n("select count(*) n from tasks where company_id=$1 and branch_id=$2 and status in ('open','in_progress','blocked')"),
    activeUsers: users.map((u) => ({ id: u.user_id, name: u.name, alsoAssignedElsewhere: u.others })),
  };
}
