import Link from "next/link";
import { asUser } from "@/lib/db";
import { gate, myBranches } from "../data";
import { addPrinter, reportPrinter } from "../actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Printers" };
export default async function Printers({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { ctx, denied } = await gate("printers"); if (denied) return denied; const { ok, err } = await searchParams, edit = ctx.has("edit", "industry");
  const d = await asUser(ctx.user.id, async (db) => ({ branches: await myBranches(db, ctx.companyId), rows: await db.q<{ id: string; name: string; model: string; branch: string; status: string; message: string; toner_pct: number | null; paper_pct: number | null; pages: string | null; last_seen_at: string | null; silent: boolean }>("select p.*, b.name branch, p.last_seen_at < now() - interval '1 day' silent from printers p join public.industry_branches($1) b on b.id = p.branch_id where p.company_id = $1 order by array_position(array['down','warning','unknown','ok'], p.status), b.name, p.name", [ctx.companyId]) }));
  const level = (n: number | null) => n === null ? "—" : <span className={n <= 15 ? "font-semibold text-danger" : ""}>{n}%{n <= 15 && " · low"}</span>;
  return (
    <><nav aria-label="Breadcrumb" className="mb-1 text-sm text-muted"><Link href="/industry" className="text-brand underline">Industry tools</Link> / Printers</nav><PageHeader title="Printers" description="Report a status by hand, or let your print server send it: POST /api/v1/devices/printers with an API key that may send device data." /><Flash ok={ok} err={err} />
      {d.rows.length === 0 ? <StateMessage title="No printers yet">Add each production printer to see its health in one place.</StateMessage> : <TableWrap label="Printers"><thead><tr><Th>Printer</Th><Th>Branch</Th><Th>Status</Th><Th num>Toner</Th><Th num>Paper</Th><Th num>Pages</Th><Th>Last heard</Th>{edit && <Th>Report</Th>}</tr></thead><tbody>{d.rows.map((p) => <tr key={p.id}><Td><span className="font-medium">{p.name}</span><span className="block text-xs text-muted">{p.model}</span></Td><Td>{p.branch}</Td><Td><Status tone={p.status === "ok" ? "ok" : p.status === "down" ? "danger" : p.status === "warning" ? "warn" : "neutral"}>{p.status === "ok" ? "Working" : p.status === "down" ? "Down" : p.status === "warning" ? "Needs attention" : "Not reported"}</Status>{p.message && <span className="block text-xs text-muted">{p.message}</span>}</Td><Td num>{level(p.toner_pct)}</Td><Td num>{level(p.paper_pct)}</Td><Td num>{p.pages ? Number(p.pages).toLocaleString("en") : "—"}</Td><Td>{p.last_seen_at ? fmtDateTime(p.last_seen_at, ctx.company.timezone) : "Never"}{p.silent && <span className="block text-xs text-warn">Silent for over a day</span>}</Td>
        {edit && <Td><form key={p.status} action={reportPrinter} className="flex items-end gap-1"><input type="hidden" name="id" value={p.id} /><select name="status" aria-label={`Status of ${p.name}`} defaultValue={p.status === "unknown" ? "ok" : p.status} className="min-h-touch rounded-md border border-line-strong bg-surface px-1 text-sm"><option value="ok">Working</option><option value="warning">Needs attention</option><option value="down">Down</option></select><input name="message" aria-label={`Message about ${p.name}`} placeholder="What's wrong" className="min-h-touch w-28 rounded-md border border-line-strong bg-surface px-1 text-sm" /><SubmitButton variant="secondary" pending="…">Save<span className="sr-only"> {p.name}</span></SubmitButton></form></Td>}</tr>)}</tbody></TableWrap>}
      {edit && <FormCard title="Add a printer" className="mt-3"><form action={addPrinter} className="space-y-2"><Select label="Branch" name="branch_id" options={d.branches} /><div className="grid gap-2 sm:grid-cols-2"><Field label="Name" name="name" required maxLength={80} /><Field label="Model" name="model" maxLength={80} /></div><SubmitButton pending="Adding…">Add printer</SubmitButton></form></FormCard>}</>
  );
}
