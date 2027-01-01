"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";

const PAGE = "/approvals/cover";
export async function startCover(f: FormData) {
  const ctx = await requireCtx();
  return run(PAGE, PAGE, "Cover saved. They've been told.", async () => {
    const from = str(f, "from"), until = str(f, "until"); for (const d of [from, until]) if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail("Choose the first and last day.");
    await asUser(ctx.user.id, (db) => db.q("select public.cover_approvals($1,$2,$3::date,$4::date,$5)", [ctx.companyId, uuid(f, "to"), from, until, str(f, "note")]));
  });
}
export async function endCover(f: FormData) {
  const ctx = await requireCtx();
  return run(PAGE, PAGE, "Cover ended.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.end_cover($1)", [uuid(f, "id")])); });
}
