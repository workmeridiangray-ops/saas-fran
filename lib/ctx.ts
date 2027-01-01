import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { asService, asUser } from "@/lib/db";
import { activeWorkspaceId, requireUser, setWorkspace, type SessionUser } from "@/lib/auth/session";
import { can as canRule, type Action, type Grant, type Membership, type Resource, type Target } from "@/lib/rules/permissions";

export interface Ctx {
  user: SessionUser;
  companyId: string;
  company: { name: string; status: string; currency: string; timezone: string; operatingModel: string; industry: string; /** First month of the financial year, 1 to 12. */ yearStarts: number; /** Made-up data to explore; never invoiced. */ isSample: boolean };
  membership: Membership;
  roleNames: string[];
  /** What the plan includes, less what the company switched off. */
  modules: string[];
  /** In the plan, but switched off in the configuration studio. */
  modulesOff: string[];
  planId: string | null;
  unread: number;
  isPlatformStaff: boolean;
  /** Set for outside people (supplier, contractor, auditor): they get the portal, not the full app. */
  /** The company's own record types (configuration studio) that are still in use. */
  recordTypes: { id: string; slug: string; plural: string }[];
  /** Pages the company designed that are meant for this person and shown in the menu. */
  pages: { slug: string; title: string }[];
  /** The company's own colour and whether it has a logo (organisation → branding). */
  branding: { colour: string | null; logo: number | null };
  favourites: { href: string; label: string }[];
  externalKind: "supplier" | "contractor" | "auditor" | null;
  /** Set when platform support is looking at a customer's workspace: read-only, until this time. */
  supportUntil: string | null;
  /** Company-chosen words for branch/task/ticket (configuration studio). Missing = use the default. */
  terms: Partial<Record<"branch" | "task" | "ticket", { singular: string; plural: string }>>;
  /** Role grants say yes (ignores record scope; the database enforces scope per row). Use for showing buttons and nav. */
  has(action: Action, resource: Resource): boolean;
  /** Full check for one specific record. */
  can(action: Action, resource: Resource, target?: Partial<Target>): boolean;
}

interface Row {
  company_id: string; name: string; status: string; currency: string; timezone: string; operating_model: string; industry: string; is_sample_data: boolean; fiscal_year_start_month: number; modules_off: string[];
  brand_ids: string[]; region_ids: string[]; branch_ids: string[]; department_ids: string[]; approval_limit_minor: string | null;
  external_kind: "supplier" | "contractor" | "auditor" | null; supplier_id: string | null;
  grants: Grant[][]; role_names: string[]; role_ids: string[]; modules: string[] | null; plan_id: string | null; support_until?: string;
}

const SQL = `
  select m.company_id, m.external_kind, m.supplier_id, c.name, c.status, c.currency, c.timezone, c.operating_model, c.industry, c.is_sample_data, c.fiscal_year_start_month, c.modules_off,
         m.brand_ids, m.region_ids, m.branch_ids, m.department_ids, m.approval_limit_minor,
         coalesce(array_agg(r.grants) filter (where r.id is not null), '{}') as grants,
         coalesce(array_agg(r.name) filter (where r.id is not null), '{}') as role_names,
         coalesce(array_agg(r.id) filter (where r.id is not null), '{}') as role_ids,
         pv.modules, pv.plan_id
    from memberships m
    join companies c on c.id = m.company_id
    left join membership_roles mr on mr.membership_id = m.id
    left join roles r on r.id = mr.role_id
    left join lateral (select * from app.current_plan(c.id)) pv on true
   where m.user_id = $1 and m.status = 'active' and c.status <> 'closed'
   group by m.company_id, c.id, m.id, pv.modules, pv.plan_id
   order by c.name`;

/** A customer's workspace, for support staff they have let in. View grants only; the database refuses writes as well. */
const SUPPORT_SQL = `
  select g.company_id, null external_kind, null supplier_id, c.name, c.status, c.currency, c.timezone, c.operating_model, c.industry, c.is_sample_data, c.fiscal_year_start_month, c.modules_off,
         '{}'::uuid[] brand_ids, '{}'::uuid[] region_ids, '{}'::uuid[] branch_ids, '{}'::uuid[] department_ids, null approval_limit_minor,
         array['[{"resource":"*","actions":["view"]}]'::jsonb] grants, '{Support}'::text[] role_names, '{}'::uuid[] role_ids, pv.modules, pv.plan_id, g.expires_at support_until
    from support_access_grants g join companies c on c.id = g.company_id left join lateral (select * from app.current_plan(c.id)) pv on true
   where g.staff_user_id = $1 and g.company_id = $2 and g.ended_at is null and g.expires_at > now() and c.status <> 'closed' order by g.expires_at desc limit 1`;
export async function supportWorkspace(userId: string, companyId: string) {
  return asUser(userId, async (db) => (await db.one<Row>(SUPPORT_SQL, [userId, companyId])) ?? undefined);
}

export async function myWorkspaces(userId: string) {
  return asUser(userId, (db) => db.q<Row>(SQL, [userId]));
}

export async function requireCtx(): Promise<Ctx> {
  const user = await requireUser();
  const rows = await myWorkspaces(user.id);
  const wanted = await activeWorkspaceId();
  let row = rows.find((r) => r.company_id === wanted);
  if (!row && wanted) {
    row = await supportWorkspace(user.id, wanted);
    // Support looks, and changes nothing: whatever a page or a request tries to send is stopped here, before any code of its own runs.
    if (row && !["GET", "HEAD"].includes((await headers()).get("x-nm-method") ?? "GET")) redirect(`/?err=${encodeURIComponent("You can look at this workspace, but not change it.")}`);
  }
  if (!row && rows.length === 0) redirect("/onboarding");
  if (!row) {
    if (rows.length === 1) row = rows[0]!;
    else redirect("/workspaces");
  }
  const unread = await asUser(user.id, async (db) => Number((await db.one<{ n: string }>("select count(*) n from notifications where user_id = $1 and read_at is null and company_id = $2", [user.id, row!.company_id]))!.n));
  const termRows = await asUser(user.id, (db) => db.q<{ term: "branch" | "task" | "ticket"; singular: string; plural: string }>("select term, singular, plural from terminology where company_id = $1", [row!.company_id]));
  const terms = Object.fromEntries(termRows.map((t) => [t.term, { singular: t.singular, plural: t.plural }])) as Ctx["terms"];
  const recordTypes = await asUser(user.id, (db) => db.q<{ id: string; slug: string; plural: string }>("select id, slug, plural from record_types where company_id = $1 and not archived order by plural", [row!.company_id]));
  const own = await asUser(user.id, async (db) => ({
    pages: await db.q<{ slug: string; title: string }>("select slug, title from company_pages where company_id = $1 and live is not null and in_menu and app.page_for_me(company_id, role_ids) order by position, title", [row!.company_id]),
    look: await db.one<{ colour: string | null; logo: number | null }>("select colour, case when logo is not null then extract(epoch from updated_at)::int end logo from company_branding where company_id = $1", [row!.company_id]),
    favourites: await db.q<{ href: string; label: string }>("select href, label from favourites where company_id = $1 and user_id = $2 order by created_at limit 30", [row!.company_id, user.id]) }));
  const staff = await asService((db) => db.one("select 1 from platform_staff where user_id = $1", [user.id]));
  const grants = row.grants.flat();
  const membership: Membership = {
    userId: user.id, companyId: row.company_id, status: "active",
    roles: [{ id: "merged", name: row.role_names.join(", "), grants }],
    scope: { brandIds: row.brand_ids, regionIds: row.region_ids, branchIds: row.branch_ids, departmentIds: row.department_ids },
    approvalLimitMinor: row.approval_limit_minor === null ? undefined : Number(row.approval_limit_minor),
  };
  const unscoped: Membership = { ...membership, scope: {} };
  return {
    user, companyId: row.company_id,
    company: { name: row.name, status: row.status, currency: row.currency, timezone: row.timezone, operatingModel: row.operating_model, industry: row.industry, yearStarts: row.fiscal_year_start_month, isSample: row.is_sample_data },
    membership, roleNames: row.role_names, modules: (row.modules ?? []).filter((m) => !row!.modules_off.includes(m)), modulesOff: (row.modules ?? []).filter((m) => row!.modules_off.includes(m)), planId: row.plan_id, unread, isPlatformStaff: !!staff, terms, recordTypes, pages: own.pages, branding: own.look ?? { colour: null, logo: null }, favourites: own.favourites, externalKind: row.external_kind, supportUntil: row.support_until ?? null,
    has: (a, r) => row!.status !== "suspended" || a === "view" || r === "billing" ? canRule(unscoped, a, r, { companyId: row!.company_id, ownerId: user.id }) : false,
    can: (a, r, t = {}) => canRule(membership, a, r, { companyId: row!.company_id, ...t }),
  };
}
export { setWorkspace };
