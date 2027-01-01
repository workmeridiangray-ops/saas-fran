import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { Bars } from "@/components/charts/Bars";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, Panel, StateMessage, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { phase, span } from "@/lib/rules/campaigns";
import { formatMinor } from "@/lib/rules/money";
import { dateLocale, fmtDate } from "@/lib/format";

export const generateMetadata = pageTitle("Campaigns");
const TONE: Record<string, Tone> = { Draft: "neutral", "In review": "warn", Upcoming: "info", Running: "ok", Ended: "warn", Closed: "neutral" };
interface Row { id: string; name: string; status: string; starts_on: string; ends_on: string; budget_minor: string | null; branches: number; joined: number; reported: number; waiting: number; leads: string | null; sales: string | null; spend: string | null }

export default async function Campaigns({ searchParams }: { searchParams: Promise<{ tab?: string; month?: string; ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "marketing", { module: "marketing", what: tr("campaigns") }); if (denied) return denied;
  const { tab = "list", ok, err, ...sp } = await searchParams, today = new Date().toLocaleDateString("en-CA", { timeZone: ctx.company.timezone }), month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7);
  const rows = await asUser(ctx.user.id, (db) => db.q<Row>(`select c.id, c.name, c.status, to_char(c.starts_on,'YYYY-MM-DD') starts_on, to_char(c.ends_on,'YYYY-MM-DD') ends_on, c.budget_minor, x.* from campaigns c left join lateral (select count(*)::int branches, count(*) filter (where status = 'accepted')::int joined, count(results_at)::int reported, count(*) filter (where change_status = 'requested')::int waiting, sum(leads) leads, sum(sales_minor) sales, sum(spend_minor) spend from campaign_branches b where b.campaign_id = c.id) x on true where c.company_id = $1 order by c.starts_on desc limit 300`, [ctx.companyId]));
  const money = (n: string | number | null) => (n === null ? "—" : formatMinor(Number(n), ctx.company.currency)), [y, m] = month.split("-").map(Number) as [number, number], days = new Date(Date.UTC(y, m, 0)).getUTCDate(), other = (d: number) => new Date(Date.UTC(y, m - 1 + d, 1)).toISOString().slice(0, 7);
  const link = (k: string, l: string) => <Link key={k} href={`/campaigns?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`inline-flex min-h-touch items-center rounded-md border px-2 text-sm ${tab === k ? "border-brand bg-brand-soft font-medium" : "border-line bg-surface hover:bg-sunken"}`}>{l}</Link>;
  const inMonth = rows.flatMap((r) => { const s = span(r, month, days); return s ? [{ r, s }] : []; }), told = rows.filter((r) => r.reported > 0);
  return (
    <>
      <PageHeader title={tr("Campaigns")} description={tr("Plan centrally, let branches adapt with approval, and see what each one did and got.")} actions={ctx.has("create", "marketing") ? <ButtonLink href="/campaigns/new" variant="primary">{tr("New campaign")}</ButtonLink> : undefined} />
      <Flash ok={ok} err={err} /><div className="mb-2 flex flex-wrap gap-1">{link("list", tr("All"))}{link("calendar", tr("Calendar"))}{link("results", tr("Results"))}</div>
      {rows.length === 0 ? <StateMessage title={tr("No campaigns yet")}>{tr("A campaign has a brief, files, steps for each branch, and results you can compare.")}</StateMessage> : tab === "calendar" ? (
        <Panel title={new Date(`${month}-01T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" })} action={<span className="flex gap-2 text-sm"><Link className="text-brand underline" href={`/campaigns?tab=calendar&month=${other(-1)}`}>{tr("Previous month")}</Link><Link className="text-brand underline" href={`/campaigns?tab=calendar&month=${other(1)}`}>{tr("Next month")}</Link></span>}>
          {inMonth.length === 0 ? <p className="text-sm text-muted">{tr("Nothing runs this month.")}</p> : <div className="relative overflow-x-auto"><div className="min-w-[44rem] space-y-1">
            <div aria-hidden className="grid text-center text-xs text-muted" style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}>{Array.from({ length: days }, (_, i) => <span key={i} className={`${month}-${String(i + 1).padStart(2, "0")}` === today ? "font-semibold text-brand" : ""}>{i + 1}</span>)}</div>
            {inMonth.map(({ r, s }) => <div key={r.id} className="grid" style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}><Link href={`/campaigns/${r.id}`} className="flex min-h-touch items-center overflow-hidden rounded-md border border-brand bg-brand-soft px-1 text-sm font-medium" style={{ gridColumn: `${s.from} / ${s.to + 1}` }} title={tr("{0}: {1} to {2}", r.name, fmtDate(r.starts_on), fmtDate(r.ends_on))}><span className="truncate">{r.name}</span><span className="sr-only">{tr(", {0} to {1}", fmtDate(r.starts_on), fmtDate(r.ends_on))}</span></Link></div>)}</div></div>}</Panel>
      ) : tab === "results" ? (told.length === 0 ? <StateMessage title={tr("No results yet")}>{tr("Branches send results once a campaign has started and every step is done.")}</StateMessage> : <div className="space-y-3">
        <Panel><Bars title={tr("Enquiries by campaign")} rows={told.map((r) => ({ label: r.name, value: Number(r.leads) })).sort((a, b) => b.value - a.value).slice(0, 15)} time={false} format={(n) => n.toLocaleString("en")} /></Panel>
        <TableWrap label={tr("Campaign results")}><thead><tr><Th>{tr("Campaign")}</Th><Th num>{tr("Branches reporting")}</Th><Th num>{tr("Enquiries")}</Th><Th num>{tr("Sales")}</Th><Th num>{tr("Spend")}</Th><Th num>{tr("Spend per enquiry")}</Th></tr></thead><tbody>{told.map((r) => <tr key={r.id}><Td><Link className="font-medium text-brand" href={`/campaigns/${r.id}`}>{r.name}</Link></Td><Td num>{tr("{0} of {1}", r.reported, r.joined)}</Td><Td num>{Number(r.leads)}</Td><Td num>{money(r.sales)}</Td><Td num>{money(r.spend)}</Td><Td num>{Number(r.leads) ? money(Math.round(Number(r.spend) / Number(r.leads))) : "—"}</Td></tr>)}</tbody></TableWrap></div>
      ) : (
        <TableWrap label={tr("Campaigns")}><thead><tr><Th>{tr("Campaign")}</Th><Th>{tr("Dates")}</Th><Th num>{tr("Branches")}</Th><Th num>{tr("Budget")}</Th><Th>{tr("Status")}</Th></tr></thead><tbody>{rows.map((r) => { const p = phase(r, today); return <tr key={r.id}><Td><Link className="font-medium text-brand" href={`/campaigns/${r.id}`}>{r.name}</Link></Td><Td>{fmtDate(r.starts_on)} – {fmtDate(r.ends_on)}</Td><Td num>{r.status === "approved" || r.status === "closed" ? tr("{0} of {1} joined", r.joined, r.branches) : r.branches}</Td><Td num>{money(r.budget_minor)}</Td><Td><Status tone={TONE[p]!}>{tr(p)}</Status>{r.waiting > 0 && <span className="block text-xs text-warn">{tr("{0} change{1} to decide", r.waiting, r.waiting > 1 ? "s" : "")}</span>}</Td></tr>; })}</tbody></TableWrap>)}
    </>
  );
}
