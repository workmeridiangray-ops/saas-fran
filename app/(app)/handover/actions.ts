"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";

export async function postHandover(f: FormData) {
  const ctx = await requireCtx(), branch = uuid(f, "branch_id"), back = `/handover?branch=${branch}`;
  return run(back, back, "Note left for the next shift.", async () => {
    const body = str(f, "body"); if (body.length < 3) fail("Write what the next shift needs to know."); if (body.length > 4000) fail("Keep the note under 4,000 characters.");
    await asUser(ctx.user.id, (db) => db.q("insert into handover_notes(company_id, branch_id, body, urgent, author_id) values ($1,$2,$3,$4,$5)", [ctx.companyId, branch, body, f.get("urgent") === "on", ctx.user.id]));
  });
}
export async function readHandover(f: FormData) {
  const ctx = await requireCtx(), back = `/handover?branch=${uuid(f, "branch_id")}`;
  return run(back, back, "Marked as read.", async () => { await asUser(ctx.user.id, (db) => db.q("insert into handover_reads(company_id, note_id, user_id) values ($1,$2,$3) on conflict do nothing", [ctx.companyId, uuid(f, "id"), ctx.user.id])); });
}
