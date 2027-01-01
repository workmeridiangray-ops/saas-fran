"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";

export async function sendAnnouncement(f: FormData) {
  const ctx = await requireCtx();
  return run("/announcements", "/announcements", "Announcement sent.", async () => {
    const until = str(f, "until"), some = str(f, "who") === "some", branches = some ? f.getAll("branch_ids").map(String).filter((b) => /^[0-9a-f-]{36}$/i.test(b)) : [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) fail("Choose the last day to show it."); if (some && branches.length === 0) fail("Tick at least one branch, or send it to everyone.");
    if (str(f, "body").length > 4000) fail("Keep the message under 4,000 characters.");
    await asUser(ctx.user.id, (db) => db.q("select public.announce($1,$2,$3,$4::uuid[],$5::date)", [ctx.companyId, str(f, "title"), str(f, "body"), branches, until]));
  });
}
export async function withdrawAnnouncement(f: FormData) {
  const ctx = await requireCtx(), id = uuid(f, "id");
  return run("/announcements", "/announcements", "Announcement withdrawn. Nobody sees it on their home page any more.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.withdraw_announcement($1)", [id])); });
}
