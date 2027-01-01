"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { run } from "@/lib/flash";
import { AREAS } from "./areas";

export async function saveMutes(f: FormData) {
  const ctx = await requireCtx(), on = new Set(f.getAll("on").map(String));
  return run("/notifications/settings", "/notifications/settings", "Saved.", () => asUser(ctx.user.id, async (db) => {
    await db.q("delete from notification_mutes where company_id = $1 and user_id = $2", [ctx.companyId, ctx.user.id]);
    await db.q("insert into notification_mutes(company_id, user_id, area) select $1, $2, unnest($3::text[])", [ctx.companyId, ctx.user.id, AREAS.filter((a) => !on.has(a))]);
  }));
}
