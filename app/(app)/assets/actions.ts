"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { parseMinor } from "@/lib/rules/money";

export async function addAsset(f: FormData) {
  const ctx = await requireCtx();
  return run("/assets", "/assets", "Asset added.", async () => {
    const name = str(f, "name"); if (name.length < 2) fail("Name the asset.");
    let cost: number | null = null; if (str(f, "cost")) { const c = parseMinor(str(f, "cost")); if (!c.ok) fail(`Cost: ${c.error}`); else cost = c.value; }
    await asUser(ctx.user.id, (db) => db.q("insert into assets(company_id, branch_id, name, serial, warranty_until, cost_minor, notes) values ($1,$2,$3,$4,$5,$6,$7)", [ctx.companyId, uuid(f, "branch_id"), name, str(f, "serial") || null, str(f, "warranty") || null, cost, str(f, "notes")]));
  });
}
export async function setAssetStatus(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"); const to = str(f, "to");
  return run("/assets", "/assets", "Asset updated.", async () => {
    if (!["active", "under_repair", "disposed"].includes(to)) fail("Unknown status.");
    if (to === "disposed" && !ctx.has("approve", "assets")) fail("Disposal needs approval from someone with that permission.");
    await asUser(ctx.user.id, (db) => db.q("update assets set status = $2 where id = $1", [id, to]));
  });
}
export async function addLicence(f: FormData) {
  const ctx = await requireCtx();
  return run("/assets?tab=licences", "/assets?tab=licences", "Licence added.", async () => {
    const name = str(f, "name"), exp = str(f, "expires_on"); if (name.length < 2) fail("Name the licence or permit."); if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) fail("Set the expiry date.");
    await asUser(ctx.user.id, (db) => db.q("insert into licences(company_id, branch_id, name, expires_on, notes) values ($1,$2,$3,$4,$5)", [ctx.companyId, str(f, "branch_id") || null, name, exp, str(f, "notes")]));
  });
}
export async function renewLicence(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"); const exp = str(f, "expires_on");
  return run("/assets?tab=licences", "/assets?tab=licences", "Licence renewed.", async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) fail("Set the new expiry date.");
    await asUser(ctx.user.id, (db) => db.q("update licences set expires_on = $2 where id = $1", [id, exp]));
  });
}
export async function moveAsset(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/assets/${id}`, `/assets/${id}`, "Moved. The new branch has been told.", async () => { const to = str(f, "branch_id"); if (!to) fail("Choose the branch it's going to."); await asUser(ctx.user.id, (db) => db.q("select public.move_asset($1, $2, $3)", [id, to, str(f, "note")])); });
}
const day = (f: FormData, k: string) => { const v = str(f, k); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; };
export async function addPlan(f: FormData) {
  const ctx = await requireCtx(); const asset = uuid(f, "asset_id"), at = `/assets/${asset}`;
  return run(at, at, "Service schedule added.", async () => {
    const title = str(f, "title"), every = Number(str(f, "every")), next = day(f, "next_due"); if (title.length < 2) fail("Say what has to be done."); if (!(Number.isInteger(every) && every >= 1 && every <= 3650)) fail("Enter how many days between services."); if (!next) fail("Choose when it's next due.");
    await asUser(ctx.user.id, (db) => db.q("insert into asset_plans(company_id, asset_id, title, every_days, next_due) values ($1,$2,$3,$4,$5)", [ctx.companyId, asset, title, every, next]));
  });
}
export async function stopPlan(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"), at = `/assets/${uuid(f, "asset_id")}`;
  return run(at, at, "Service schedule stopped.", async () => { if (!(await asUser(ctx.user.id, (db) => db.q("update asset_plans set active = false where id = $1 and active returning id", [id]))).length) fail("That schedule was already stopped."); });
}
export async function openJob(f: FormData) {
  const ctx = await requireCtx(); const asset = uuid(f, "asset_id"), at = `/assets/${asset}`;
  return run(at, at, "Job opened.", async () => {
    const title = str(f, "title"); if (title.length < 2) fail("Say what is wrong or what has to be done.");
    await asUser(ctx.user.id, async (db) => {
      await db.q("insert into asset_jobs(company_id, asset_id, kind, title, details, contractor, assignee_id, due_on, opened_by) values ($1,$2,'repair',$3,$4,$5,$6,$7,$8)", [ctx.companyId, asset, title, str(f, "details"), str(f, "contractor") || null, str(f, "assignee_id") || null, day(f, "due_on"), ctx.user.id]);
      if (f.get("out") && !(await db.q("update assets set status = 'under_repair' where id = $1 and status <> 'disposed' returning id", [asset])).length) fail("You can't change this equipment.");
    });
  });
}
async function moveJob(f: FormData, to: "in_progress" | "done" | "cancelled", message: string) {
  const ctx = await requireCtx(); const id = uuid(f, "id"), asset = uuid(f, "asset_id"), at = `/assets/${asset}`;
  return run(at, at, message, async () => {
    const outcome = str(f, "outcome"); if (to === "done" && outcome.length < 3) fail("Say what was done.");
    let cost: number | null = null; if (str(f, "cost")) { const c = parseMinor(str(f, "cost")); if (!c.ok) fail(`Cost: ${c.error}`); else cost = c.value; }
    await asUser(ctx.user.id, async (db) => {
      if (!(await db.q("update asset_jobs set status = $2, outcome = coalesce(nullif($3,''), outcome), cost_minor = coalesce($4, cost_minor) where id = $1 and status in ('open', 'in_progress') returning id", [id, to, outcome, cost])).length) fail("That job is already finished.");
      if (to === "done" && f.get("back")) await db.q("update assets set status = 'active' where id = $1 and status = 'under_repair'", [asset]);
    });
  });
}
// One server action per button (formAction): the button pressed decides what runs.
export async function startJob(f: FormData) { return moveJob(f, "in_progress", "Job started."); }
export async function finishJob(f: FormData) { return moveJob(f, "done", "Job finished."); }
export async function cancelJob(f: FormData) { return moveJob(f, "cancelled", "Job cancelled."); }
