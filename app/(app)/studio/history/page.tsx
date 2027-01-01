import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDateTime, titleCase } from "@/lib/format";

export const generateMetadata = pageTitle("Set-up history");
/** Tables that hold how the company is set up: what to call them, and which column names the thing that changed. */
const SETUP: Record<string, [label: string, name: string]> = {
  companies: ["Company profile and modules", "name"], custom_fields: ["Field", "label"], record_types: ["Record type", "plural"], terminology: ["Terminology", ""], automations: ["Automatic action", ""], record_approvals: ["Approval steps", ""], company_pages: ["Page", "title"], number_formats: ["Numbering", "prefix"], roles: ["Role", "name"],
  approval_rules: ["Approval rule", "name"], ticket_categories: ["Ticket category", "name"], course_rules: ["Training rule", ""], checklist_templates: ["Checklist template", "name"], inspection_templates: ["Inspection template", "name"], royalty_rules: ["Royalty rule", ""], sla_policies: ["Ticket deadline", ""], company_branding: ["Logo and colour", ""],
  account_codes: ["Accounting code", "code"], brands: ["Brand", "name"], regions: ["Region", "name"], departments: ["Department", "name"], legal_entities: ["Legal entity", "name"], webhook_endpoints: ["Webhook", ""], asset_plans: ["Service plan", "title"], task_schedules: ["Repeating task", "title"],
};

export default async function History({ searchParams }: { searchParams: Promise<{ about?: string; page?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "organisation", { action: "configure", what: tr("the set-up history") }); if (denied) return denied;
  const { about = "", page = "1" } = await searchParams, p = Math.max(1, Number(page) || 1), size = 50, tables = Object.hasOwn(SETUP, about) ? [about] : Object.keys(SETUP);
  const { rows, names } = await asUser(ctx.user.id, async (db) => {
    const rows = await db.q<{ at: string; who: string | null; table_name: string; op: string; row_id: string | null; changed_fields: string[] | null }>("select a.at, coalesce(nullif(p.display_name,''), p.email) who, a.table_name, a.op, a.row_id, a.changed_fields from audit_log a left join profiles p on p.id = a.actor where a.company_id = $1 and a.table_name = any ($2) order by a.id desc limit $3 offset $4", [ctx.companyId, tables, size + 1, (p - 1) * size]);
    const names = new Map<string, string>();
    for (const t of new Set(rows.map((r) => r.table_name))) { const col = SETUP[t]![1]; if (!col) continue;   // both come from the list above, never from the address
      for (const n of await db.q<{ id: string; n: string }>(`select id::text, ${col} n from ${t} where id = any ($1::uuid[])`, [rows.filter((r) => r.table_name === t && /^[0-9a-f-]{36}$/i.test(r.row_id ?? "")).map((r) => r.row_id)])) names.set(n.id, n.n); }
    return { rows, names };
  });
  const more = rows.length > size, to = (n: number) => `/studio/history?${new URLSearchParams({ ...(about && { about }), page: String(n) })}`;
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/studio" className="text-brand underline">{tr("Configuration studio")}</Link> / {tr("Set-up history")}</nav>
      <PageHeader title={tr("Set-up history")} description={tr("Who changed how the company is set up, and when. It can't be edited or deleted.")} />
      <form className="mb-2 flex items-end gap-1" role="search" aria-label={tr("Filter the history")}><div><label htmlFor="about" className="mb-0.5 block text-xs font-medium text-muted">{tr("About")}</label><select id="about" name="about" defaultValue={about} className="min-h-touch rounded-md border border-line-strong bg-surface px-1.5 text-sm"><option value="">{tr("All")}</option>{Object.entries(SETUP).map(([k, [l]]) => <option key={k} value={k}>{tr(l)}</option>)}</select></div>
        <button className="inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium">{tr("Apply")}</button></form>
      {rows.length === 0 ? <StateMessage title={tr("Nothing recorded")}>{tr("Changes to fields, roles, rules, templates and settings appear here as they happen.")}</StateMessage> : (
        <TableWrap label={tr("Set-up history")}><thead><tr><Th>{tr("When")}</Th><Th>{tr("Who")}</Th><Th>{tr("What")}</Th><Th>{tr("Action")}</Th><Th>{tr("Fields changed")}</Th></tr></thead>
          <tbody>{rows.slice(0, size).map((r, i) => <tr key={i}><Td>{fmtDateTime(r.at, ctx.company.timezone)}</Td><Td>{r.who ?? <span className="text-muted">{tr("System")}</span>}</Td><Td>{tr(SETUP[r.table_name]![0])}{r.row_id && (names.get(r.row_id) ?? !/^[0-9a-f-]{36}$/i.test(r.row_id)) && <span className="block text-xs text-muted">{names.get(r.row_id) ?? tr(titleCase(r.row_id))}</span>}</Td>
            <Td><Status tone={r.op === "DELETE" ? "danger" : r.op === "INSERT" ? "ok" : "info"}>{r.op === "INSERT" ? tr("Created") : r.op === "UPDATE" ? tr("Changed") : tr("Deleted")}</Status></Td><Td className="text-xs text-muted">{r.changed_fields?.map(titleCase).join(", ") ?? "—"}</Td></tr>)}</tbody></TableWrap>)}
      <div className="mt-2 flex gap-2 text-sm">{p > 1 && <Link className="font-medium text-brand" href={to(p - 1)}>{tr("Newer")}</Link>}{more && <Link className="font-medium text-brand" href={to(p + 1)}>{tr("Older")}</Link>}</div>
    </>
  );
}
