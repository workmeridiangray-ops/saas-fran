"use server";
import { redirect } from "next/navigation";
import { asService, asUser } from "@/lib/db";
import { clearWorkspace, requireUser, setWorkspace } from "@/lib/auth/session";
import { supportWorkspace } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { link, sendMail } from "@/lib/mail";
import { platformAudit, requireStaff } from "@/lib/platform";

export async function answer(f: FormData) {
  const staff = await requireStaff(["support", "technical", "billing"]); const id = uuid(f, "id"), body = str(f, "body"), back = `/platform/support/${id}`;
  return run(back, back, "Answer sent.", async () => {
    if (body.length < 2) fail("Write a message.");
    const to = await asService(async (db) => {
      const r = await db.one<{ company_id: string; subject: string; created_by: string; email: string }>("update support_requests r set status = 'waiting', updated_at = now() from profiles p where r.id = $1 and p.id = r.created_by returning r.company_id, r.subject, r.created_by, p.email", [id]); if (!r) return fail("That request no longer exists.");
      await db.q("insert into support_messages(company_id, request_id, author_id, from_staff, body) values ($1,$2,$3,true,$4)", [r.company_id, id, staff.user.id, body.slice(0, 5000)]);
      await db.q("insert into notifications(company_id, user_id, title, body, href) select $1, $2, 'Support answered: ' || $3::text, '', '/support/' || $4::text where exists (select 1 from memberships where company_id = $1 and user_id = $2 and status = 'active')", [r.company_id, r.created_by, r.subject, id]);
      return r;
    }, staff.user.id);
    await sendMail(to.email, (tr) => [tr("Support answered: {0}", to.subject), tr("{0}\n\nReply here: {1}", body, link(`/support/${id}`))]);
  });
}
export async function askAccess(f: FormData) {
  const staff = await requireStaff(["support", "technical"]); const id = uuid(f, "id"), reason = str(f, "reason"), hours = Number(str(f, "hours")), back = `/platform/support/${id}`;
  return run(back, back, "Asked. They'll get a message, and you'll get one when they answer.", async () => {
    if (reason.length < 5) fail("Say what you need to look at, in words the customer will understand."); if (![1, 4, 24, 72].includes(hours)) fail("Choose how long you need.");
    const people = await asService(async (db) => {
      const r = await db.one<{ company_id: string }>("select company_id from support_requests where id = $1", [id]); if (!r) return fail("That request no longer exists.");
      if (await db.one("select 1 from support_access_requests where company_id = $1 and staff_user_id = $2 and status = 'pending'", [r.company_id, staff.user.id])) fail("You've already asked. They haven't answered yet.");
      await db.q("insert into support_access_requests(company_id, staff_user_id, request_id, reason, hours) values ($1,$2,$3,$4,$5)", [r.company_id, staff.user.id, id, reason.slice(0, 500), hours]);
      await platformAudit(db, staff.user.id, r.company_id, "support_access_requests", "asked", id);
      const who = await db.q<{ id: string; email: string }>(`select distinct p.id, p.email from memberships m join profiles p on p.id = m.user_id join membership_roles mr on mr.membership_id = m.id join roles r on r.id = mr.role_id cross join lateral jsonb_array_elements(r.grants) g
        where m.company_id = $1 and m.status = 'active' and m.external_kind is null and g->>'resource' in ('*','users') and (g->'actions' = '"*"'::jsonb or g->'actions' ? 'configure')`, [r.company_id]);
      for (const w of who) await db.q("insert into notifications(company_id, user_id, title, body, href) values ($1,$2,'Support asks to look at your workspace',$3,'/support')", [r.company_id, w.id, reason.slice(0, 300)]);
      return who;
    }, staff.user.id);
    for (const w of people) await sendMail(w.email, (tr) => [tr("Support asks to look at your workspace"), tr("Reason: {0}\n\nIt would be read only and end by itself. Allow or decline here: {1}", reason, link("/support"))]);
  });
}
/** Every opening is stamped on the grant the customer sees, and logged. */
export async function openWorkspace(f: FormData) {
  const staff = await requireStaff(["support", "technical"]); const id = uuid(f, "company_id");
  if (!(await supportWorkspace(staff.user.id, id))) redirect(`/platform/companies/${id}?err=${encodeURIComponent("The customer hasn't allowed access, or it has ended.")}`);
  await asService(async (db) => { await db.q("update support_access_grants set last_opened_at = now() where company_id = $1 and staff_user_id = $2 and ended_at is null and expires_at > now()", [id, staff.user.id]); await platformAudit(db, staff.user.id, id, "companies", "support:opened", id); }, staff.user.id);
  await setWorkspace(id); redirect("/");
}
export async function leaveWorkspace() { await requireUser(); await clearWorkspace(); redirect("/platform/support"); }
export async function giveUpAccess(f: FormData) {
  const staff = await requireStaff(["support", "technical"]); const id = uuid(f, "id"), company = uuid(f, "company_id");
  return run(`/platform/companies/${company}`, `/platform/companies/${company}`, "Access ended.", async () => { await asUser(staff.user.id, (db) => db.q("select public.end_support_access($1)", [id])); });
}
