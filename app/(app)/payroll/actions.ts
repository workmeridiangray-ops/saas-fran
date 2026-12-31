"use server";
import { asUser, type Db } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { parseMinor } from "@/lib/rules/money";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const go = (path: string, msg: string, fn: (db: Db, company: string) => Promise<string | void>) => run(path, path, msg, async () => { const ctx = await requireCtx(); return asUser(ctx.user.id, (db) => fn(db, ctx.companyId)); });
const amount = (f: FormData, k: string, l: string) => { const m = parseMinor(str(f, k)); if (!m.ok) fail(`${l}: ${m.error}`); return m.ok ? m.value : 0; };
const int = (f: FormData, k: string, l: string, scale = 1) => { const n = Number(str(f, k)); if (str(f, k) === "" || !Number.isFinite(n) || n < 0) fail(`Enter ${l}.`); return Math.round(n * scale); };
export async function createRun(f: FormData) { return go("/payroll", "Pay run calculated. Check it, then have someone else approve it.", async (db, c) => { const a = str(f, "from"), b = str(f, "to"); if (!DATE.test(a) || !DATE.test(b) || b < a) fail("Set the first and last day."); if ((Date.parse(b) - Date.parse(a)) / 864e5 > 45) fail("A pay run covers 46 days at most."); return `/payroll/${(await db.one<{ id: string }>("select public.pay_run_create($1,$2,$3) id", [c, a, b]))!.id}`; }); }
export async function saveRate(f: FormData) { return go("/payroll?tab=rates", "Pay rate saved.", async (db, c) => { const kind = str(f, "kind"); if (!["hourly", "monthly", "none"].includes(kind)) fail("Choose how they're paid."); if (!DATE.test(str(f, "from"))) fail("Set the date it starts."); const rate = kind === "none" ? 0 : amount(f, "rate", "Rate"); if (kind !== "none" && rate <= 0) fail("Enter the rate."); await db.q("select public.pay_rate_set($1,$2,$3,$4,$5)", [c, uuid(f, "user_id"), kind, rate, str(f, "from")]); }); }
export async function saveSettings(f: FormData) { return go("/payroll?tab=rules", "Pay rules saved. Recalculate any draft to use them.", async (db, c) => { const m = Number(str(f, "multiplier")); if (!(m >= 1 && m <= 5)) fail("The overtime multiplier is between 1 and 5."); const after = int(f, "after", "the weekly hours before overtime", 60), lv = int(f, "leave", "the paid hours for a day of leave", 60); if (after > 10080 || lv > 1440) fail("That's more hours than there are."); await db.q("select public.pay_settings_save($1,$2,$3,$4)", [c, after, m, lv]); }); }
const onRun = (f: FormData, msg: string, sql: string, args: () => unknown[] = () => []) => { const id = uuid(f, "id"); return go(`/payroll/${id}`, msg, async (db) => { await db.q(sql, [id, ...args()]); }); };
export async function recalc(f: FormData) { return onRun(f, "Recalculated.", "select public.pay_run_recalc($1)"); }
export async function adjust(f: FormData) { return onRun(f, "Adjustment added.", "select public.pay_adjust($1,$2,$3,$4)", () => { if (str(f, "label").length < 3) fail("Say what the adjustment is for."); const n = amount(f, "amount", "Amount"); if (n === 0) fail("Enter an amount."); return [uuid(f, "user_id"), str(f, "label").slice(0, 120), str(f, "sign") === "-" ? -Math.abs(n) : n]; }); }
export async function unadjust(f: FormData) { const id = uuid(f, "id"); return go(`/payroll/${id}`, "Adjustment removed.", async (db) => { await db.q("select public.pay_unadjust($1)", [uuid(f, "adjustment")]); }); }
export async function approveRun(f: FormData) { return onRun(f, "Approved. Everyone can now see their own pay.", "select public.pay_run_approve($1,$2)", () => [Number(str(f, "total"))]); }
export async function markPaid(f: FormData) { return onRun(f, "Marked as paid.", "select public.pay_run_paid($1)"); }
export async function cancelRun(f: FormData) { return onRun(f, "Pay run cancelled. Its time can go into another run.", "select public.pay_run_cancel($1,$2)", () => { if (str(f, "reason").length < 3) fail("Say why it's cancelled."); return [str(f, "reason")]; }); }
