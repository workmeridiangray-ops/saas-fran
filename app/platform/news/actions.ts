"use server";
import { asService } from "@/lib/db";
import { fail, run, str, uuid } from "@/lib/flash";
import { zonedToIso } from "@/lib/format";
import { platformAudit, requireStaff } from "@/lib/platform";

const P = "/platform/news";
export async function publishUpdate(f: FormData) {
  const staff = await requireStaff(["support"]);
  return run(P, P, "Published.", async () => {
    const [t, b, te, be] = ["title", "body", "title_es", "body_es"].map((k) => str(f, k)) as [string, string, string, string]; if (t.length < 3 || b.length < 3) fail("Write a title and what changed."); if (!te !== !be) fail("Fill in both Spanish fields, or neither.");
    await asService(async (db) => { const r = await db.one<{ id: string }>("insert into product_updates(title, body, title_es, body_es, created_by) values ($1,$2,$3,$4,$5) returning id", [t.slice(0, 200), b.slice(0, 5000), te.slice(0, 200) || null, be.slice(0, 5000) || null, staff.user.id]); await platformAudit(db, staff.user.id, null, "product_updates", "new", r!.id); }, staff.user.id);
  });
}
export async function removeUpdate(f: FormData) {
  const staff = await requireStaff(["support"]); const id = uuid(f, "id");
  return run(P, P, "Removed.", async () => { await asService(async (db) => { await db.q("delete from product_updates where id = $1", [id]); await platformAudit(db, staff.user.id, null, "product_updates", "removed", id); }, staff.user.id); });
}
export async function openNotice(f: FormData) {
  const staff = await requireStaff(["support", "technical"]);
  return run(P, P, "Shown on the status page.", async () => {
    const title = str(f, "title"), impact = str(f, "impact"), body = str(f, "body"), at = str(f, "starts_at"); if (title.length < 3 || body.length < 3) fail("Write a title and what people will notice."); if (!["planned", "slow", "down"].includes(impact)) fail("Choose how bad it is."); if (impact === "planned" && !at) fail("Say when the planned work starts.");
    await asService(async (db) => { const r = await db.one<{ id: string }>("insert into service_notices(title, impact, starts_at, created_by) values ($1,$2,coalesce($3::timestamptz, now()),$4) returning id", [title.slice(0, 200), impact, at ? zonedToIso(at, "UTC") : null, staff.user.id]); await db.q("insert into service_notice_updates(notice_id, body) values ($1,$2)", [r!.id, body.slice(0, 2000)]); await platformAudit(db, staff.user.id, null, "service_notices", "new", r!.id); }, staff.user.id);
  });
}
async function add(f: FormData, resolved: boolean) {
  const staff = await requireStaff(["support", "technical"]); const id = uuid(f, "id"), body = str(f, "body");
  return run(P, P, resolved ? "Marked as resolved." : "Update added.", async () => { if (body.length < 3) fail("Write what has changed.");
    await asService(async (db) => { await db.q("insert into service_notice_updates(notice_id, body) select id, $2 from service_notices where id = $1 and resolved_at is null", [id, body.slice(0, 2000)]); if (resolved) await db.q("update service_notices set resolved_at = now(), starts_at = least(starts_at, now()) where id = $1 and resolved_at is null", [id]); await platformAudit(db, staff.user.id, null, "service_notices", resolved ? "resolved" : "update", id); }, staff.user.id); });
}
export async function updateNotice(f: FormData) { return add(f, false); }
export async function resolveNotice(f: FormData) { return add(f, true); }
