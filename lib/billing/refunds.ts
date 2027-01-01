import { asService } from "@/lib/db";
import { refundCheckout } from "./stripe";

/** Carries out a card refund that has been written down, and records what Stripe says. Safe to call again at any time. */
export async function settleCredit(id: string): Promise<"done" | "pending" | "failed"> {
  const c = await asService((db) => db.one<{ amount: string; session_id: string; company_id: string; number: string; status: string }>(
    "select c.amount_minor amount, c.company_id, c.number, c.status, (select a.session_id from payment_attempts a where a.invoice_id = c.invoice_id and a.status = 'paid' order by a.settled_at limit 1) session_id from platform_credits c where c.id = $1 and c.method = 'card'", [id]));
  if (!c) return "failed"; if (c.status !== "pending") return c.status as "done" | "failed";
  let out: { id?: string; status: "done" | "pending" | "failed"; problem?: string };
  try { out = await refundCheckout({ sessionId: c.session_id, ref: id, amountMinor: Number(c.amount) }); }
  catch (e) { out = { status: (e as { refused?: boolean }).refused ? "failed" : "pending", problem: (e as Error).message }; }
  await asService((db) => db.q("update platform_credits set status = $2, reference = coalesce($3, reference), problem = $4, settled_at = case when $2 = 'pending' then null else now() end where id = $1 and status = 'pending'", [id, out.status, out.id ?? null, out.problem?.slice(0, 300) ?? null]));
  return out.status;
}
