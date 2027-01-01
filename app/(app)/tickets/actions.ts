"use server";
import { notChangedSince } from "@/lib/stale";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { redirect } from "next/navigation";
import { bulkResult, eachOne, idsOf, safeBack } from "@/lib/bulk";
import { attempt, fail, run, str, uuid } from "@/lib/flash";
import { loadFields } from "@/lib/studio";
import { parseCustom } from "@/lib/rules/studio";

const KINDS = ["internal", "customer_complaint", "incident"], PRI = ["low", "normal", "high", "urgent"];
export async function createTicket(f: FormData) {
  const ctx = await requireCtx(); const kind = str(f, "kind"), pri = str(f, "priority");
  return run("/tickets/new", "/tickets", "Ticket raised.", async () => {
    const title = str(f, "title"); if (title.length < 3) fail("Give the ticket a short title.");
    if (!KINDS.includes(kind) || !PRI.includes(pri)) fail("Choose a type and priority.");
    const id = await asUser(ctx.user.id, async (db) => {
      const number = (await db.one<{ n: string }>("select app.next_number($1,'ticket','TCK') n", [ctx.companyId]))!.n;
      const cf = parseCustom(await loadFields(db, ctx.companyId, "tickets"), (n) => f.get(n) as string | null); if (cf.error) fail(cf.error);
      return (await db.one<{ id: string }>("insert into tickets(company_id, branch_id, number, kind, category, title, body, priority, assignee_id, created_by, custom, department_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id",
        [ctx.companyId, str(f, "branch_id") || null, number, kind, str(f, "category") || "general", title, str(f, "body"), pri, str(f, "assignee_id") || null, ctx.user.id, JSON.stringify(cf.values), str(f, "department_id") || null]))!.id;
    });
    return `/tickets/${id}`;
  });
}
export async function updateTicket(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id"); const to = str(f, "to"); const resolution = str(f, "resolution"); const assignee = str(f, "assignee_id");
  return run(`/tickets/${id}`, `/tickets/${id}`, "Ticket updated.", async () => {
    if (!["open", "in_progress", "resolved", "closed"].includes(to)) fail("Unknown status.");
    if ((to === "resolved" || to === "closed") && resolution.length < 3) fail("Say how it was resolved.");
    const n = await asUser(ctx.user.id, async (db) => { await notChangedSince(db, "tickets", id, ctx.companyId, f); return db.q("update tickets set status = $2, resolution = coalesce(nullif($3,''), resolution), resolved_at = case when $2 in ('resolved','closed') then now() else null end, assignee_id = coalesce(nullif($4,'')::uuid, assignee_id), department_id = case $5 when '' then department_id when 'none' then null else $5::uuid end where id = $1 returning id", [id, to, resolution, assignee, str(f, "department_id")]); });
    if (n.length === 0) fail("You can't update that ticket.");
  });
}
export async function commentTicket(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/tickets/${id}`, `/tickets/${id}`, "Comment added.", async () => {
    const body = str(f, "body"); if (!body) fail("Write a comment first.");
    await asUser(ctx.user.id, (db) => db.q("insert into ticket_comments(company_id, ticket_id, author_id, body) values ($1,$2,$3,$4)", [ctx.companyId, id, ctx.user.id, body]));
  });
}

const branchIds = (f: FormData) => [...new Set(f.getAll("branch_ids").map(String).filter((u) => /^[0-9a-f-]{36}$/i.test(u)))];
export async function declareIncident(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/tickets/${id}`, `/tickets/incidents/${id}`, "Major incident declared. The affected branches have been told.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.declare_incident($1, $2, $3, $4)", [id, str(f, "impact"), branchIds(f), str(f, "lead_id") || ctx.user.id])); });
}
export async function updateIncident(f: FormData) {
  const ctx = await requireCtx(); const id = uuid(f, "id");
  return run(`/tickets/incidents/${id}`, `/tickets/incidents/${id}`, "Update sent to the affected branches.", async () => { await asUser(ctx.user.id, (db) => db.q("select public.update_incident($1, $2, $3, $4)", [id, str(f, "stage"), str(f, "body"), str(f, "review")])); });
}

export async function addCategory(f: FormData) {
  const ctx = await requireCtx(), at = "/tickets/categories", name = str(f, "name");
  return run(at, at, "Category saved. It applies to tickets raised from now on.", async () => {
    if (name.length < 2 || name.length > 60) fail("Give the category a name of 2 to 60 letters.");
    await asUser(ctx.user.id, async (db) => {
      if (await db.one("select 1 from ticket_categories where company_id = $1 and active and lower(name) = lower($2)", [ctx.companyId, name])) fail("There is already a category with that name.");
      await db.q("insert into ticket_categories(company_id, name, department_id, assignee_id) values ($1,$2,$3,$4)", [ctx.companyId, name, str(f, "department_id") || null, str(f, "assignee_id") || null]); });
  });
}
export async function retireCategory(f: FormData) {
  const ctx = await requireCtx(), at = "/tickets/categories", id = uuid(f, "id");
  return run(at, at, "Category removed. Tickets already raised keep it.", async () => { if (!(await asUser(ctx.user.id, (db) => db.q("update ticket_categories set active = false where id = $1 returning id", [id]))).length) fail("You can't change that one."); });
}
export async function saveSla(f: FormData) {
  const ctx = await requireCtx();
  return run("/tickets?tab=sla", "/tickets?tab=sla", "Response deadlines saved. They apply to tickets raised from now on.", async () => {
    await asUser(ctx.user.id, async (db) => {
      for (const p of PRI) {
        const h = str(f, `h:${p}`); if (h === "") { await db.q("delete from sla_policies where company_id = $1 and priority = $2", [ctx.companyId, p]); continue; }
        const n = Number(h); if (!Number.isInteger(n) || n < 1 || n > 8760) fail(`${p}: enter whole hours between 1 and 8760.`);
        await db.q("insert into sla_policies(company_id, priority, resolve_hours) values ($1,$2,$3) on conflict (company_id, priority) do update set resolve_hours = excluded.resolve_hours", [ctx.companyId, p, n]);
      }
    });
  });
}

export async function changeTickets(f: FormData) {
  const ctx = await requireCtx(); const ids = idsOf(f.getAll("id").map(String)), back = safeBack(str(f, "back"), "/tickets"), err = `/tickets/bulk?${new URLSearchParams([["back", back], ...ids.map((i) => ["id", i])])}`;
  let to = "";
  await attempt(err, async () => {
    const status = str(f, "status"), who = str(f, "assignee_id"), priority = str(f, "priority"), resolution = str(f, "resolution"), over = status === "resolved" || status === "closed";
    if (ids.length === 0) fail("Nothing was chosen. Go back and tick some rows."); if (!status && !who && !priority) fail("Choose at least one thing to change.");
    if (status && !["open", "in_progress", "resolved", "closed"].includes(status)) fail("Unknown status."); if (priority && !["low", "normal", "high", "urgent"].includes(priority)) fail("Unknown priority."); if (who && who !== "none" && !/^[0-9a-f-]{36}$/i.test(who)) fail("A required choice is missing."); if (over && resolution.length < 3) fail("Say how they were resolved.");
    const r = await eachOne(ctx.user.id, ids, `update tickets set status = coalesce(nullif($2, ''), status), assignee_id = case $3 when '' then assignee_id when 'none' then null else $3::uuid end, priority = coalesce(nullif($4, ''), priority),
      resolution = case when $2 in ('resolved','closed') then $5 else resolution end, resolved_at = case when $2 in ('resolved','closed') then now() when $2 in ('open','in_progress') then null else resolved_at end where id = $1 returning id`, [status, who, priority, resolution], "You can't change that one.");
    if (who && who !== "none" && who !== ctx.user.id && r.done > 0) await asUser(ctx.user.id, (db) => db.q("insert into notifications(company_id, user_id, title, body, href) values ($1,$2,$3,'','/tickets')", [ctx.companyId, who, r.done === 1 ? "A ticket was given to you" : `${r.done} tickets were given to you`]));
    to = bulkResult("/tickets", back, r, "ticket");
  });
  redirect(to);
}
