"use server";
import { asService } from "@/lib/db";
import { fail, run, str, uuid } from "@/lib/flash";
import { platformAudit, requireStaff } from "@/lib/platform";

export async function saveDemo(f: FormData) {
  const staff = await requireStaff(["support", "billing"]); const id = uuid(f, "id"), status = str(f, "status"), P = "/platform/demos";
  return run(P, P, "Saved.", async () => { if (!["new", "contacted", "done"].includes(status)) fail("Unknown status.");
    await asService(async (db) => { await db.q("update demo_requests set status = $2, note = $3 where id = $1", [id, status, str(f, "note").slice(0, 1000)]); await platformAudit(db, staff.user.id, null, "demo_requests", status, id); }, staff.user.id); });
}
