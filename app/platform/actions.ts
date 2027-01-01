"use server";
import { asService } from "@/lib/db";
import { fail, run, str, uuid } from "@/lib/flash";
import { platformAudit, requireStaff } from "@/lib/platform";
import { parseMinor } from "@/lib/rules/money";
import { settleCredit } from "@/lib/billing/refunds";
import { cardPayments } from "@/lib/billing/provider";
import { refundCheckout } from "@/lib/billing/stripe";

export async function setCompanyStatus(f: FormData) {
  const staff = await requireStaff(["super_admin", "billing"]); const id = uuid(f, "id"); const to = str(f, "to"); const reason = str(f, "reason");
  return run(`/platform/companies/${id}`, `/platform/companies/${id}`, to === "suspended" ? "Company suspended." : "Company reactivated.", async () => {
    if (!["suspended", "active"].includes(to)) fail("Unknown status.");
    if (reason.length < 5) fail("Record why, for the audit trail.");
    await asService(async (db) => {
      await db.q("update companies set status = $2 where id = $1 and status <> 'closed'", [id, to]);
      await platformAudit(db, staff.user.id, id, "companies", `status:${to}:${reason}`.slice(0, 200), id);
    }, staff.user.id);
  });
}
export async function markInvoicePaid(f: FormData) {
  const staff = await requireStaff(["super_admin", "billing"]); const id = uuid(f, "id"); const back = str(f, "back").startsWith("/platform") ? str(f, "back") : "/platform/invoices";
  return run(back, back, "Payment recorded. The company is active again.", async () => {
    await asService(async (db) => {
      await db.q("select app.mark_invoice_paid($1)", [id]);
      await platformAudit(db, staff.user.id, null, "platform_invoices", "paid", id);
    }, staff.user.id);
  });
}
export async function voidInvoice(f: FormData) {
  const staff = await requireStaff(["super_admin", "billing"]); const id = uuid(f, "id");
  return run("/platform/invoices", "/platform/invoices", "Invoice voided.", async () => {
    await asService(async (db) => { await db.q("update platform_invoices set status = 'void' where id = $1 and status = 'open'", [id]); await platformAudit(db, staff.user.id, null, "platform_invoices", "void", id); }, staff.user.id);
  });
}
/** A credit note on a paid invoice: back to the card that paid it, or recorded because the money went back another way. */
export async function creditInvoice(f: FormData) {
  const staff = await requireStaff(["super_admin", "billing"]); const id = uuid(f, "id"), back = `/platform/invoices/${id}`, method = str(f, "method");
  return run(back, back, "Credit note written. Where the money is shows below.", async () => {
    const amount = parseMinor(str(f, "amount")), reason = str(f, "reason"), reference = str(f, "reference").slice(0, 200);
    if (!amount.ok || amount.value <= 0) return fail("Enter the amount to credit, such as 25.00."); if (reason.length < 3) fail("Say why. The customer sees this."); if (!["card", "other"].includes(method)) fail("Choose how the money goes back.");
    if (method === "card" && !cardPayments()) fail("Card payments aren't set up."); if (method === "other" && reference.length < 3) fail("Say how the money went back, such as the bank transfer's reference.");
    const credit = await asService(async (db) => { const c = (await db.one<{ id: string }>("select app.start_credit($1,$2,$3,$4,$5,$6) id", [id, amount.value, reason.slice(0, 500), method, reference || null, staff.user.id]))!.id; await platformAudit(db, staff.user.id, null, "platform_credits", method, c); return c; }, staff.user.id);
    if (method === "card") await settleCredit(credit);
  });
}
/** Asks Stripe what became of a refund we had no clear answer about. Never sends the money twice. */
export async function checkCredit(f: FormData) {
  await requireStaff(["super_admin", "billing"]); const id = uuid(f, "id"), invoice = uuid(f, "invoice"), back = `/platform/invoices/${invoice}`;
  return run(back, back, "Checked with Stripe.", async () => { await settleCredit(id); });
}
/** A payment for an invoice that was already settled, or one that didn't match: all of it goes back. */
export async function refundAttempt(f: FormData) {
  const staff = await requireStaff(["super_admin", "billing"]); const id = uuid(f, "id");
  return run("/platform/invoices", "/platform/invoices", "The payment was refunded.", async () => {
    if (!cardPayments()) fail("Card payments aren't set up.");
    const a = await asService((db) => db.one<{ session_id: string }>("select session_id from payment_attempts where id = $1 and status in ('mismatch','duplicate') and refunded_at is null", [id])); if (!a) return fail("That payment has already been refunded.");
    const r = await refundCheckout({ sessionId: a.session_id, ref: `attempt-${id}` }).catch((e: Error) => fail(`Stripe didn't make the refund: ${e.message}`)); if (r.status === "failed") fail(`Stripe didn't make the refund: ${r.problem ?? "no detail"}`);
    await asService(async (db) => { await db.q("update payment_attempts set refunded_at = now(), refund_reference = $2 where id = $1", [id, r.id]); await platformAudit(db, staff.user.id, null, "payment_attempts", "refund", id); }, staff.user.id);
  });
}
/** A plan edit never touches existing versions: it appends a new version that new subscriptions and renewals pick up. */
export async function newPlanVersion(f: FormData) {
  const staff = await requireStaff(["super_admin"]); const plan = str(f, "plan_id");
  return run("/platform/plans", "/platform/plans", "New plan version published. Existing subscribers keep their current version until they change plan.", async () => {
    const price = parseMinor(str(f, "price")); if (!price.ok) fail(`Price: ${price.error}`);
    const n = (k: string) => { const v = str(f, k); return v === "" ? null : Number(v); };
    const modules = str(f, "modules").split(",").map((x) => x.trim()).filter(Boolean);
    if (modules.length === 0) fail("List the included modules, separated by commas.");
    await asService(async (db) => {
      const v = (await db.one<{ v: number }>("select coalesce(max(version),0)+1 v from plan_versions where plan_id = $1", [plan]))!.v;
      if (v === 1) fail("Unknown plan.");
      await db.q("insert into plan_versions(plan_id, version, monthly_price_minor, max_branches, max_users, storage_mb, modules) values ($1,$2,$3,$4,$5,$6,$7)", [plan, v, price.ok ? price.value : 0, n("max_branches"), n("max_users"), n("storage_mb"), modules]);
      await platformAudit(db, staff.user.id, null, "plan_versions", `new:${plan}:v${v}`, plan);
    }, staff.user.id);
  });
}
