import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { gate, myBranches } from "../data";
import { addPrinter, reportPrinter } from "../actions";
import { Field, FormCard, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, StateMessage, Status, TableWrap, Td, Th } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("Printers");
export default async function Printers({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const { ctx, denied } = await gate("printers"); if (denied) return denied; const { ok, err } = await searchParams, edit = ctx.has("edit", "industry");
  const d = await asUser(ctx.user.id, async (db) => ({ branches: await myBranches(db, ctx.companyId), rows: await db.q<{ id: string; name: string; model: string; branch: string; status: string; message: string; toner_pct: number | null; paper_pct: number | null; pages: string | null; last_seen_at: string | null; silent: boolean }>("select p.*, b.name branch, p.last_seen_at < now() - interval '1 day' silent from printers p join public.industry_branches($1) b on b.id = p.branch_id where p.company_id = $1 order by array_position(array['down','warning','unknown','ok'], p.status), b.name, p.name", [ctx.companyId]) }));
  const level = (n: number | null) => n === null ? "—" : <span className={n <= 15 ? "font-semibold text-danger" : ""}>{n}%{n <= 15 && tr(" · low")}</span>;
  return (
    <><nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/industry" className="text-brand underline">{tr("Industry tools")}</Link> / {tr("Printers")}</nav><PageHeader title={tr("Printers")} description={tr("Report a status by hand, or let your print server send it: POST /api/v1/devices/printers with an API key that may send device data.")} /><Flash ok={ok} err={err} />
      {d.rows.length === 0 ? <StateMessage title={tr("No printers yet")}>{tr("Add each production printer to see its health in one place.")}</StateMessage> : <TableWrap label={tr("Printers")}><thead><tr><Th>{tr("Printer")}</Th><Th>{tr("Branch")}</Th><Th>{tr("Status")}</Th><Th num>{tr("Toner")}</Th><Th num>{tr("Paper")}</Th><Th num>{tr("Pages")}</Th><Th>{tr("Last heard")}</Th>{edit && <Th>{tr("Report¦do")}</Th>}</tr></thead><tbody>{d.rows.map((p) => <tr key={p.id}><Td><span className="font-medium">{p.name}</span><span className="block text-xs text-muted">{p.model}</span></Td><Td>{p.branch}</Td><Td><Status tone={p.status === "ok" ? "ok" : p.status === "down" ? "danger" : p.status === "warning" ? "warn" : "neutral"}>{p.status === "ok" ? tr("Working") : p.status === "down" ? tr("Down") : p.status === "warning" ? tr("Needs attention") : tr("Not reported")}</Status>{p.message && <span className="block text-xs text-muted">{p.message}</span>}</Td><Td num>{level(p.toner_pct)}</Td><Td num>{level(p.paper_pct)}</Td><Td num>{p.pages ? Number(p.pages).toLocaleString("en") : "—"}</Td><Td>{p.last_seen_at ? fmtDateTime(p.last_seen_at, ctx.company.timezone) : tr("Never")}{p.silent && <span className="block text-xs text-warn">{tr("Silent for over a day")}</span>}</Td>
        {edit && <Td><form key={p.status} action={reportPrinter} className="flex min-w-[15rem] flex-wrap items-end gap-1"><input type="hidden" name="id" value={p.id} /><select name="status" aria-label={tr("Status of {0}", p.name)} defaultValue={p.status === "unknown" ? "ok" : p.status} className="min-h-touch rounded-md border border-line-strong bg-surface px-1 text-sm"><option value="ok">{tr("Working")}</option><option value="warning">{tr("Needs attention")}</option><option value="down">{tr("Down")}</option></select><input name="message" aria-label={tr("Message about {0}", p.name)} placeholder={tr("What's wrong")} className="min-h-touch w-28 rounded-md border border-line-strong bg-surface px-1 text-sm" /><SubmitButton variant="secondary" pending="…">{tr("Save")}<span className="sr-only"> {p.name}</span></SubmitButton></form></Td>}</tr>)}</tbody></TableWrap>}
      {edit && <FormCard title={tr("Add a printer")} className="mt-3"><form action={addPrinter} className="space-y-2"><Select label={tr("Branch")} name="branch_id" options={d.branches} /><div className="grid gap-2 sm:grid-cols-2"><Field label={tr("Name")} name="name" required maxLength={80} /><Field label={tr("Model")} name="model" maxLength={80} /></div><SubmitButton pending={tr("Adding…")}>{tr("Add printer")}</SubmitButton></form></FormCard>}</>
  );
}
