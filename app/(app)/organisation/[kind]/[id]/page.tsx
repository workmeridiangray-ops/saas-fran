import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { saveOrgItem } from "../../actions";
import { ORG_KINDS, type OrgKind } from "@/lib/rules/org";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, Metric, PageHeader, Panel, Status, TableWrap, Td, Th } from "@/components/ui";
import { formatMinor } from "@/lib/rules/money";
import { fmtDate, titleCase } from "@/lib/format";

export default async function OrgItem({ params, searchParams }: { params: Promise<{ kind: string; id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "organisation", { what: tr("the organisation") }); if (denied) return denied;
  const p = await params, { ok, err } = await searchParams, id = p.id; if (!Object.hasOwn(ORG_KINDS, p.kind) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const kind = p.kind as OrgKind, k = ORG_KINDS[kind], on = (m: string, r: Parameters<typeof ctx.has>[1]) => ctx.modules.includes(m) && ctx.has("view", r), dept = kind === "departments";
  const d = await asUser(ctx.user.id, async (db) => {
    const row = await db.one<{ name: string; status: string; stage?: string; tax_id?: string | null }>(`select * from ${k.table} where id = $1 and company_id = $2`, [id, ctx.companyId]); if (!row) return null;
    const n = async (show: boolean, sql: string) => (show ? Number((await db.one<{ n: string }>(sql, [ctx.companyId, id]))!.n) : null), where = k.column ? `branch_id in (select id from branches where company_id = $1 and ${k.column} = $2)` : "department_id = $2";
    return { row,
      branches: k.column ? await db.q<{ id: string; name: string; code: string; status: string; address: string | null }>(`select id, name, code, status, address->>'line1' address from branches where company_id = $1 and ${k.column} = $2 order by status = 'closed', name`, [ctx.companyId, id]) : [],
      people: dept && ctx.has("view", "people") ? await db.q<{ user_id: string; name: string }>("select s.user_id, coalesce(nullif(x.display_name,''), x.email) name from staff_profiles s join profiles x on x.id = s.user_id join memberships m on m.company_id = s.company_id and m.user_id = s.user_id and m.status = 'active' where s.company_id = $1 and s.department_id = $2 order by 2", [ctx.companyId, id]) : [],
      tasks: await n(on("tasks", "tasks"), `select count(*) n from tasks where company_id = $1 and status in ('open','in_progress','blocked') and ${where}`), late: await n(on("tasks", "tasks"), `select count(*) n from tasks where company_id = $1 and status in ('open','in_progress','blocked') and due_at < now() and ${where}`),
      tickets: await n(on("tickets", "tickets"), `select count(*) n from tickets where company_id = $1 and status in ('open','in_progress') and ${where}`),
      score: dept || !on("inspections", "inspections") ? undefined : (await db.one<{ s: string | null }>(`select round(avg(score)) s from inspections where company_id = $1 and status = 'completed' and not set_aside and completed_at > now() - interval '90 days' and ${where}`, [ctx.companyId, id]))!.s,
      sales: dept || !on("royalties", "sales") ? undefined : await db.one<{ net: string | null; month: string | null }>(`select sum(gross_minor - exclusions_minor + adjustments_minor) net, max(period)::text as month from sales_reports r where company_id = $1 and ${where} and period = (select max(period) from sales_reports where company_id = $1 and ${where})`, [ctx.companyId, id]),
      owed: kind === "partners" && on("royalties", "royalties") ? Number((await db.one<{ n: string }>("select coalesce(sum(app.statement_outstanding(id)),0) n from statements where company_id = $1 and partner_id = $2 and status = 'issued'", [ctx.companyId, id]))!.n) : null,
      agreements: kind === "partners" && on("franchise", "franchise") ? await db.q<{ id: string; number: string; status: string; start_date: string; end_date: string }>("select id, number, status, start_date::text, end_date::text from agreements where company_id = $1 and partner_id = $2 order by start_date desc", [ctx.companyId, id]) : [] };
  });
  if (!d) notFound(); const { row } = d, at = `${k.place}:${id}`, money = (n: number) => formatMinor(n, ctx.company.currency);
  const link = (path: string) => (k.place ? `${path}${path.includes("?") ? "&" : "?"}at=${at}` : undefined);
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/organisation" className="text-brand underline">{tr("Organisation")}</Link> / {tr(k.title)} / {row.name}</nav>
      <PageHeader title={row.name} description={tr(k.one)} actions={<>{row.stage && <Status tone={row.stage === "active" ? "ok" : row.stage === "terminated" ? "danger" : "info"}>{tr(row.stage)}</Status>}{row.status === "archived" && <Status tone="neutral">{tr("Archived")}</Status>}{k.place && row.status !== "archived" && <ButtonLink href={`/?at=${at}`}>{tr("Open command centre")}</ButtonLink>}</>} /><Flash ok={ok} err={err} />
      <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {k.column && <Metric label={tr("Open branches")} value={String(d.branches.filter((b) => b.status === "active").length)} note={tr("{0} in all", d.branches.length)} />}
        {d.tasks !== null && <Metric label={tr("Open tasks")} value={String(d.tasks)} note={tr("{0} overdue", d.late)} href={link("/tasks")} tone={d.late ? "danger" : undefined} />}
        {d.tickets !== null && <Metric label={tr("Open tickets")} value={String(d.tickets)} note={tr("Waiting or being worked on")} href={link("/tickets")} />}
        {d.score !== undefined && <Metric label={tr("Inspection score")} value={d.score === null ? "—" : `${d.score}%`} note={tr("Average of the last 90 days")} />}
        {d.sales !== undefined && <Metric label={tr("Net sales")} value={d.sales?.net ? money(Number(d.sales.net)) : "—"} note={d.sales?.month ? tr("Latest month reported: {0}", d.sales.month.slice(0, 7)) : tr("No sales reported yet")} />}
        {d.owed !== null && <Metric label={tr("Royalties owed")} value={money(d.owed)} note={tr("Issued and not paid")} href="/royalties?tab=statements" tone={d.owed > 0 ? "warn" : undefined} />}
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-[1fr_22rem]"><div className="space-y-3">
        {k.column && (d.branches.length === 0 ? <Panel title={tr("Branches")}><p className="text-sm text-muted">{tr("No branch belongs here yet. Choose it on a branch's own page.")}</p></Panel> : <TableWrap label={tr("Branches")}><thead><tr><Th>{tr("Branch")}</Th><Th>{tr("Address")}</Th><Th>{tr("Status")}</Th></tr></thead><tbody>{d.branches.map((b) => <tr key={b.id}><Td><Link className="font-medium text-brand" href={`/branches/${b.id}`}>{b.name}</Link><span className="block text-xs text-muted">{b.code}</span></Td><Td>{b.address || "—"}</Td><Td><Status tone={b.status === "active" ? "ok" : "neutral"}>{tr(titleCase(b.status))}</Status></Td></tr>)}</tbody></TableWrap>)}
        {kind === "partners" && on("franchise", "franchise") && <Panel title={tr("Agreements")}>{d.agreements.length === 0 ? <p className="text-sm text-muted">{tr("None yet.")}</p> : <ul className="divide-y divide-line">{d.agreements.map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm"><Link className="font-medium text-brand" href={`/franchise/agreements/${a.id}`}>{a.number}</Link><span className="text-muted">{fmtDate(a.start_date)} – {fmtDate(a.end_date)}</span><Status tone={a.status === "active" ? "ok" : "neutral"}>{tr(titleCase(a.status))}</Status></li>)}</ul>}</Panel>}
        {dept && <Panel title={tr("People in this department")}>{d.people.length === 0 ? <p className="text-sm text-muted">{tr("Nobody yet. Choose the department in a person's job details.")}</p> : <ul className="divide-y divide-line">{d.people.map((x) => <li key={x.user_id} className="py-1 text-sm"><Link className="font-medium text-brand" href={`/staff/${x.user_id}`}>{x.name}</Link></li>)}</ul>}</Panel>}</div>
        {ctx.has("edit", kind === "partners" ? "franchise" : "organisation") && <FormCard title={tr("Details")}><form action={saveOrgItem} className="space-y-2"><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><Field label={tr("Name")} name="name" defaultValue={row.name} required maxLength={120} />
          {kind === "entities" && <Field label={tr("Tax number")} name="tax_id" defaultValue={row.tax_id ?? ""} maxLength={60} />}<SubmitButton pending={tr("Saving…")}>{tr("Save")}</SubmitButton></form></FormCard>}
      </div>
    </>
  );
}
