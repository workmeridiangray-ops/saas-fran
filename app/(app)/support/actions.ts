"use server";
import { asService, asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { link, sendMail } from "@/lib/mail";

/** Support staff work from a queue; the email tells them something new is in it. */
async function tellStaff(company: string, subject: string, id: string) {
  const staff = await asService((db) => db.q<{ email: string }>("select p.email from platform_staff s join profiles p on p.id = s.user_id where s.role in ('support','super_admin')"));
  for (const s of staff) await sendMail(s.email, (tr) => [tr("Help request from {0}", company), tr("{0}\n\nAnswer it: {1}", subject, link(`/platform/support/${id}`))]);
}
export async function askForHelp(f: FormData) {
  const ctx = await requireCtx(); const subject = str(f, "subject"), body = str(f, "body"), category = str(f, "category");
  return run("/support", "/support", "Sent. We'll answer here and by email.", async () => {
    if (!["question", "problem", "billing", "idea"].includes(category)) fail("Choose what it's about.");
    if (subject.length < 3) fail("Say in a few words what it's about."); if (body.length < 2) fail("Describe what you need.");
    const id = await asUser(ctx.user.id, async (db) => (await db.one<{ id: string }>("select public.open_support_request($1,$2,$3,$4) id", [ctx.companyId, category, subject.slice(0, 150), body.slice(0, 5000)]))!.id);
    await tellStaff(ctx.company.name, subject, id); return `/support/${id}`;
  });
}
async function reply(f: FormData, solved: boolean) {
  const ctx = await requireCtx(); const id = uuid(f, "id"), body = str(f, "body"), back = `/support/${id}`;
  return run(back, back, solved ? "Marked as solved." : "Message sent.", async () => {
    if (!solved && body.length < 2) fail("Write a message.");
    await asUser(ctx.user.id, (db) => db.q("select public.reply_support_request($1,$2,$3)", [id, body.slice(0, 5000), solved]));
    if (!solved) { const r = await asUser(ctx.user.id, (db) => db.one<{ subject: string }>("select subject from support_requests where id = $1", [id])); await tellStaff(ctx.company.name, r?.subject ?? "", id); }
  });
}
export async function replyHelp(f: FormData) { return reply(f, false); }
export async function solveHelp(f: FormData) { return reply(f, true); }
async function decide(f: FormData, allow: boolean) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/support", "/support", allow ? "Access allowed. You can end it at any time." : "Access declined.", async () => {
    await asUser(ctx.user.id, (db) => db.q("select public.decide_support_access($1,$2)", [id, allow]));
    const s = await asService((db) => db.one<{ email: string }>("select p.email from support_access_requests r join profiles p on p.id = r.staff_user_id where r.id = $1 and r.company_id = $2", [id, ctx.companyId]));
    if (s) await sendMail(s.email, (tr) => [allow ? tr("{0} allowed you to look at their workspace", ctx.company.name) : tr("{0} declined access to their workspace", ctx.company.name), link(`/platform/companies/${ctx.companyId}`)]);
  });
}
export async function allowAccess(f: FormData) { return decide(f, true); }
export async function declineAccess(f: FormData) { return decide(f, false); }
export async function endAccess(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/support", "/support", "Access ended.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.end_support_access($1)", [id])); });
}
