"use server";
import { asUser, type Db } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { zonedToIso } from "@/lib/format";

const go = (path: string, msg: string, fn: (db: Db, ctx: Awaited<ReturnType<typeof requireCtx>>) => Promise<void>) => run(path, path, msg, async () => { const ctx = await requireCtx(); await asUser(ctx.user.id, (db) => fn(db, ctx)); });
const breakOf = (f: FormData) => { const n = Number(str(f, "break") || 0); if (!Number.isInteger(n) || n < 0 || n > 480) fail("Enter the break in whole minutes."); return n; };
export async function clockIn(f: FormData) { return go("/time", "You're clocked in.", async (db, ctx) => { await db.q("select public.clock_in($1,$2)", [ctx.companyId, uuid(f, "branch_id")]); }); }
export async function clockOut(f: FormData) { return go("/time", "You're clocked out. Your manager will check the time.", async (db, ctx) => { await db.q("select public.clock_out($1,$2,$3)", [ctx.companyId, breakOf(f), str(f, "note")]); }); }
/** Adds missing time or corrects an entry. Clock times are read in the branch's own time zone; a finish before the start means the next day. */
export async function fixTime(f: FormData) {
  const id = str(f, "id") || null, back = str(f, "team") ? "/time?tab=team" : "/time";
  return run(id ? `/time?${str(f, "team") ? "tab=team&" : ""}fix=${id}` : back, back, "Saved. It needs approval before it's paid.", async () => {
    const ctx = await requireCtx(), day = str(f, "day"), from = str(f, "from"), to = str(f, "to"); if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(to)) fail("Enter the day, start and finish."); if (str(f, "reason").length < 3) fail("Say why the time is being added or changed.");
    await asUser(ctx.user.id, async (db) => { const b = uuid(f, "branch_id"), tz = (await db.one<{ timezone: string }>("select timezone from public.work_branches($1) where id = $2", [ctx.companyId, b]))?.timezone ?? ctx.company.timezone, next = new Date(new Date(day + "T00:00:00Z").getTime() + 864e5).toISOString().slice(0, 10);
      await db.q("select public.time_fix($1,$2,$3,$4,$5,$6,$7,$8)", [ctx.companyId, id, str(f, "user_id") || ctx.user.id, b, zonedToIso(`${day}T${from}`, tz), zonedToIso(`${to <= from ? next : day}T${to}`, tz), breakOf(f), str(f, "reason")]); });
  });
}
const picked = (f: FormData) => { const l = f.getAll("entry").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x)); if (l.length === 0) fail("Tick the entries first."); return l; };
export async function approveTime(f: FormData) { return go("/time?tab=team", "Approved.", async (db, ctx) => { await db.q("select public.time_decide($1,$2,true,$3)", [ctx.companyId, picked(f), str(f, "note")]); }); }
export async function refuseTime(f: FormData) { return go("/time?tab=team", "Refused. The person has been told.", async (db, ctx) => { await db.q("select public.time_decide($1,$2,false,$3)", [ctx.companyId, picked(f), str(f, "note")]); }); }
export async function resolvePunch(f: FormData) { return go("/time?tab=team", "Cleared.", async (db) => { await db.q("select public.punch_resolve($1)", [Number(str(f, "id"))]); }); }
export async function setStaffNumber(f: FormData) { return go("/time?tab=numbers", "Staff number saved.", async (db, ctx) => { await db.q("select public.set_staff_number($1,$2,$3)", [ctx.companyId, uuid(f, "user_id"), str(f, "staff_no")]); }); }
