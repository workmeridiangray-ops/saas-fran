"use server";
import { asService, asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str, uuid } from "@/lib/flash";
import { checkSeat, joinFrom, sendInvitation } from "@/lib/invitations";
import { issueToken } from "@/lib/auth/tokens";
import { link, sendMail } from "@/lib/mail";
import { ACTIONS, RESOURCES } from "@/lib/rules/permissions";

export async function inviteMember(f: FormData) {
  const ctx = await requireCtx(); const email = str(f, "email").toLowerCase(); const roleId = uuid(f, "role_id");
  const ids = (k: string) => f.getAll(k).map(String).filter((b) => /^[0-9a-f-]{36}$/i.test(b));
  const branches = ids("branch_ids"), brands = ids("brand_ids"), regions = ids("region_ids"), departments = ids("department_ids");
  return run("/people", "/people", `Invitation sent to ${email}.`, async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("Enter a valid email address.");
    const inv = await asUser(ctx.user.id, async (db) => {
      await checkSeat(db, ctx.companyId);
      await db.q("update invitations set status = 'expired' where company_id = $1 and email = $2 and status = 'pending' and expires_at < now()", [ctx.companyId, email]);
      return (await db.one<{ id: string }>("insert into invitations(company_id, email, role_id, branch_ids, brand_ids, region_ids, invited_by, department_ids) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id", [ctx.companyId, email, roleId, branches, brands, regions, ctx.user.id, departments]))!.id;
    });
    await sendInvitation(ctx, inv, email);
  });
}

export async function revokeInvitation(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/people", "/people", "Invitation withdrawn.", async () => {
    await asUser(ctx.user.id, (db) => db.q("update invitations set status = 'revoked' where id = $1 and status = 'pending'", [id]));
    await asService((db) => db.q("update identity.tokens set used_at = now() where kind = 'invitation' and payload->>'invitation_id' = $1 and used_at is null", [id]));
  });
}

export async function updateMember(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"); const roleId = uuid(f, "role_id");
  const ids = (k: string) => f.getAll(k).map(String).filter((b) => /^[0-9a-f-]{36}$/i.test(b));
  const branches = ids("branch_ids"), brands = ids("brand_ids"), regions = ids("region_ids"), departments = ids("department_ids");
  const limit = str(f, "limit"); const status = str(f, "status") === "suspended" ? "suspended" : "active";
  return run("/people", "/people", "Access updated.", async () => {
    await asUser(ctx.user.id, async (db) => {
      const m = await db.one<{ user_id: string }>("select user_id from memberships where id = $1 and company_id = $2", [id, ctx.companyId]);
      if (!m) fail("That person wasn't found.");
      if (m!.user_id === ctx.user.id && (status === "suspended")) fail("You can't suspend your own access.");
      if (m!.user_id === ctx.user.id) { const cur = await db.one("select 1 from membership_roles where membership_id = $1 and role_id = $2", [id, roleId]); if (!cur) fail("You can't change your own role. Ask another administrator."); }
      let lim: number | null = null;
      if (limit !== "") { const n = Number(limit); if (!Number.isFinite(n) || n < 0) fail("Approval limit must be a positive amount."); lim = Math.round(n * 100); }
      await db.q("update memberships set branch_ids = $2, brand_ids = $5, region_ids = $6, approval_limit_minor = $3, status = $4, department_ids = $7 where id = $1", [id, branches, lim, status, brands, regions, departments]);
      await db.q("delete from membership_roles where membership_id = $1 and company_id = $2", [id, ctx.companyId]);
      await db.q("insert into membership_roles(membership_id, role_id, company_id) values ($1,$2,$3)", [id, roleId, ctx.companyId]);
    });
  });
}

export async function saveRole(f: FormData) {
  const ctx = await requireCtx(); const id = str(f, "id"); const name = str(f, "name");
  return run("/people/roles", "/people/roles", `Role “${name}” saved.`, async () => {
    if (name.length < 2) fail("Give the role a name.");
    const grants = RESOURCES.map((r) => ({ resource: r, actions: ACTIONS.filter((a) => f.get(`g:${r}:${a}`) === "on"), ...(f.get(`own:${r}`) === "on" ? { ownOnly: true } : {}) }))
      .filter((g) => g.actions.length > 0);
    if (grants.length === 0) fail("Pick at least one permission.");
    await asUser(ctx.user.id, async (db) => {
      if (id) {
        const cur = await db.one<{ name: string }>("select name from roles where id = $1 and company_id = $2", [id, ctx.companyId]);
        if (!cur) fail("That role wasn't found.");
        if (cur!.name === "Company owner") fail("The owner role always has full access and can't be edited.");
        await db.q("update roles set name = $3, grants = $4 where id = $1 and company_id = $2", [id, ctx.companyId, name, JSON.stringify(grants)]);
      } else await db.q("insert into roles(company_id, name, grants) values ($1,$2,$3)", [ctx.companyId, name, JSON.stringify(grants)]);
    });
  });
}

const PORTAL_KINDS = ["supplier", "contractor", "auditor"] as const;
/** Invite someone outside the company. Their role is fixed by the system, not chosen here. */
export async function inviteExternal(f: FormData) {
  const ctx = await requireCtx(); const email = str(f, "email").toLowerCase(); const kind = str(f, "kind") as (typeof PORTAL_KINDS)[number];
  const branches = f.getAll("branch_ids").map(String).filter((b) => /^[0-9a-f-]{36}$/i.test(b));
  return run("/people", "/people", `Portal invitation sent to ${email}.`, async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("Enter a valid email address.");
    if (!PORTAL_KINDS.includes(kind)) fail("Choose what kind of outside person this is.");
    const supplier = kind === "supplier" ? uuid(f, "supplier_id") : null;
    const inv = await asUser(ctx.user.id, async (db) => {
      const existing = await db.one("select 1 from memberships m join profiles p on p.id = m.user_id where m.company_id = $1 and lower(p.email) = $2", [ctx.companyId, email]);
      if (existing) fail("That person is already a member of this company.");
      const roleId = (await db.one<{ r: string }>("select public.ensure_portal_role($1, $2) r", [ctx.companyId, kind]))!.r;
      await db.q("update invitations set status = 'expired' where company_id = $1 and email = $2 and status = 'pending' and expires_at < now()", [ctx.companyId, email]);
      return (await db.one<{ id: string }>("insert into invitations(company_id, email, role_id, branch_ids, invited_by, external_kind, supplier_id) values ($1,$2,$3,$4,$5,$6,$7) returning id", [ctx.companyId, email, roleId, kind === "supplier" ? [] : branches, ctx.user.id, kind, supplier]))!.id;
    });
    const token = await issueToken("invitation", null, "7 days", { invitation_id: inv, company_id: ctx.companyId });
    await sendMail(email, (tr) => [tr("{0} has given you portal access", ctx.company.name), tr("{0} invited you to the {1} portal as {2}.\n\nAccept: {3}\n\nThis link works for 7 days.", ctx.user.displayName || ctx.user.email, ctx.company.name, tr(kind === "auditor" ? "an auditor" : kind === "supplier" ? "a supplier" : "a contractor"), link(`/invite/${token}`))]);
  });
}

/** The code to hand to staff. A new one stops the old one working. */
export async function newJoinCode() { return joinCode(true); }
export async function stopJoinCode() { return joinCode(false); }
async function joinCode(on: boolean) {
  const ctx = await requireCtx();
  return run("/people", "/people", on ? "Here is the code. Anyone you give it to can ask to join; you still decide." : "The code no longer works.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.set_join_code($1, $2)", [ctx.companyId, on])); });
}
/** Saying yes goes through an invitation, so every rule about who may give which access applies here too. */
export async function letIn(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"), role = uuid(f, "role_id"), branches = f.getAll("branch_ids").map(String).filter((b) => /^[0-9a-f-]{36}$/i.test(b));
  return run("/people", "/people", "They're in. We've emailed them.", async () => {
    const { inv, who } = await asUser(ctx.user.id, async (db) => {
      await checkSeat(db, ctx.companyId);
      const who = (await db.q<{ id: string; user_id: string; email: string }>("select id, user_id, email from public.join_queue($1)", [ctx.companyId])).find((x) => x.id === id); if (!who) return fail("That request was already answered.");
      await db.q("update invitations set status = 'revoked' where company_id = $1 and email = $2 and status = 'pending'", [ctx.companyId, who.email]);
      return { who, inv: (await db.one<{ id: string }>("insert into invitations(company_id, email, role_id, branch_ids, invited_by) values ($1,$2,$3,$4,$5) returning id", [ctx.companyId, who.email, role, branches, ctx.user.id]))!.id };
    });
    try { await asService(async (db) => { await joinFrom(db, inv, ctx.companyId, { id: who.user_id, email: who.email }); await db.q("update join_requests set status = 'approved', decided_by = $2, decided_at = now() where id = $1 and status = 'pending'", [id, ctx.user.id]); }, ctx.user.id); }
    catch (e) { await asUser(ctx.user.id, (db) => db.q("update invitations set status = 'revoked' where id = $1", [inv])); throw e; }
    await sendMail(who.email, (tr) => [tr("You can now open {0}", ctx.company.name), tr("Your request to join {0} was accepted.\n\nOpen it here: {1}", ctx.company.name, link("/workspaces"))]);
  });
}
export async function turnDown(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run("/people", "/people", "Request declined.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.decide_join($1, false)", [id])); });
}
