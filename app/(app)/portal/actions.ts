"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";

export async function acknowledgeOrder(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/portal", "/portal", "Order acknowledged. The buyer can see it.", async () => {
    if (ctx.externalKind !== "supplier") fail("Only supplier portal users can acknowledge orders.");
    const note = str(f, "note"); if (note.length > 500) fail("Keep the note under 500 characters.");
    await asUser(ctx.user.id, (db) => db.q("select public.portal_acknowledge($1, $2)", [id, note]));
  });
}
