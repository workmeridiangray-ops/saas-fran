import type { Db } from "@/lib/db";
import { fail } from "@/lib/flash";
import type { Ctx } from "@/lib/ctx";
import { issueToken } from "@/lib/auth/tokens";
import { link, sendMail } from "@/lib/mail";

export async function sendInvitation(ctx: Ctx, id: string, email: string) {
  const token = await issueToken("invitation", null, "7 days", { invitation_id: id, company_id: ctx.companyId });
  await sendMail(email, (tr) => [tr("You're invited to {0}", ctx.company.name), tr("{0} invited you to join {1}.\n\nAccept the invitation: {2}\n\nThis link works for 7 days.", ctx.user.displayName || ctx.user.email, ctx.company.name, link(`/invite/${token}`))]);
}

/** Seats left on the plan, counting invitations already out. */
export async function checkSeat(db: Db, company: string) {
  const plan = await db.one<{ max_users: number | null }>("select max_users from app.current_plan($1)", [company]); if (plan?.max_users == null) return;
  const u = (await db.one<{ users: number; pending_invites: number }>("select users, pending_invites from public.company_usage($1)", [company]))!;
  if (u.users + u.pending_invites >= plan.max_users) fail(`Your plan includes ${plan.max_users} users and you've reached it. Upgrade the plan to invite more people.`);
}

/** Turns an invitation into a membership. Runs as the server, for the person whose confirmed address it was made out to. */
export async function joinFrom(db: Db, invitation: string, company: string, me: { id: string; email: string }) {
  const inv = await db.one<{ email: string; role_id: string; branch_ids: string[]; brand_ids: string[]; region_ids: string[]; department_ids: string[]; external_kind: string | null; supplier_id: string | null; status: string; expires_at: string }>("select email, role_id, branch_ids, brand_ids, region_ids, department_ids, external_kind, supplier_id, status, expires_at from invitations where id = $1 and company_id = $2 for update", [invitation, company]);
  if (!inv || inv.status !== "pending" || new Date(inv.expires_at) < new Date()) return fail("This invitation is no longer valid. Ask for a new one.");
  if (inv.email.toLowerCase() !== me.email.toLowerCase()) fail(`This invitation was sent to ${inv.email}. Sign in with that address to accept it.`);
  // Someone coming back gets only what this invitation gives, not the roles they had when their access was stopped.
  await db.q("delete from membership_roles where membership_id in (select id from memberships where company_id = $1 and user_id = $2 and status <> 'active')", [company, me.id]);
  const m = await db.one<{ id: string }>(
    `insert into memberships(company_id, user_id, status, branch_ids, brand_ids, region_ids, external_kind, supplier_id, department_ids) values ($1,$2,'active',$3,$4,$5,$6,$7,$8)
     on conflict (company_id, user_id) do update set status = 'active', branch_ids = excluded.branch_ids, brand_ids = excluded.brand_ids, region_ids = excluded.region_ids, department_ids = excluded.department_ids, external_kind = excluded.external_kind, supplier_id = excluded.supplier_id returning id`, [company, me.id, inv.branch_ids, inv.brand_ids, inv.region_ids, inv.external_kind, inv.supplier_id, inv.department_ids]);
  await db.q("insert into membership_roles(membership_id, role_id, company_id) values ($1,$2,$3) on conflict do nothing", [m!.id, inv.role_id, company]);
  await db.q("update invitations set status = 'accepted' where id = $1", [invitation]);
  return company;
}
