import { loadLocale, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { acceptQuote, closeQuoteRequest } from "../../actions";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { ButtonLink, PageHeader, Panel, Status, TableWrap, Td, Th, type Tone } from "@/components/ui";
import { fmtDate, titleCase } from "@/lib/format";
import { formatMinor } from "@/lib/rules/money";

const TONE: Record<string, Tone> = { invited: "neutral", quoted: "info", accepted: "ok", declined: "warn", not_chosen: "neutral" };
export default async function QuotePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "purchasing", { module: "purchasing", what: tr("purchasing") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const r = await db.one<{ id: string; number: string; title: string; details: string; needed_by: string | null; status: string; branch: string | null }>("select r.*, b.name branch from quote_requests r left join branches b on b.id = r.branch_id where r.id = $1 and r.company_id = $2", [id, ctx.companyId]); if (!r) return null;
    return { r, quotes: await db.q<{ id: string; who: string; amount_minor: string | null; lead_days: number | null; note: string; status: string; files: { id: string; filename: string }[] | null }>("select q.id, coalesce(s.name, nullif(p.display_name,''), p.email) who, q.amount_minor, q.lead_days, q.note, q.status, (select json_agg(json_build_object('id', a.id, 'filename', a.filename)) from attachments a where a.subject_table = 'quotes' and a.subject_id = q.id) files from quotes q left join suppliers s on s.id = q.supplier_id left join profiles p on p.id = q.contractor_id where q.request_id = $1 order by q.amount_minor nulls last, 2", [id]) };
  });
  if (!d) notFound(); const { r } = d, may = ctx.has("approve", "purchasing") && r.status === "open";
  return (
    <><nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/purchasing?tab=quotes" className="text-brand underline">{tr("Quotes")}</Link> / {r.number}</nav>
      <PageHeader title={r.title} description={`${r.number}${r.branch ? ` · ${r.branch}` : ""}${r.needed_by ? tr(" · needed by {0}", fmtDate(r.needed_by)) : ""}`} actions={<Status tone={r.status === "awarded" ? "ok" : r.status === "open" ? "info" : "neutral"}>{tr(titleCase(r.status))}</Status>} /><Flash ok={ok} err={err} />
      {r.details && <div className="mb-3 max-w-prose"><Panel title={tr("Details")}><p className="whitespace-pre-line text-sm">{r.details}</p></Panel></div>}
      <TableWrap label={tr("Quotes")}><thead><tr><Th>{tr("From")}</Th><Th num>{tr("Price")}</Th><Th num>{tr("Lead time")}</Th><Th>{tr("Terms")}</Th><Th>{tr("Files")}</Th><Th>{tr("Status")}</Th><Th><span className="sr-only">{tr("Choose")}</span></Th></tr></thead>
        <tbody>{d.quotes.map((q) => <tr key={q.id}><Td className="font-medium">{q.who}</Td><Td num>{q.amount_minor ? formatMinor(Number(q.amount_minor), ctx.company.currency) : "—"}</Td><Td num>{q.lead_days === null ? "—" : tr("{0} days", q.lead_days)}</Td><Td>{q.note || "—"}</Td><Td>{q.files?.map((x) => <a key={x.id} className="block text-brand underline" href={`/api/files/${x.id}`}>{x.filename}</a>) ?? "—"}</Td><Td><Status tone={TONE[q.status] ?? "neutral"}>{q.status === "invited" ? tr("Asked") : tr(titleCase(q.status))}</Status></Td>
          <Td>{may && q.status === "quoted" && <form action={acceptQuote}><input type="hidden" name="request_id" value={r.id} /><input type="hidden" name="quote_id" value={q.id} /><SubmitButton pending="…">{tr("Accept")}<span className="sr-only"> {q.who}</span></SubmitButton></form>}</Td></tr>)}</tbody></TableWrap>
      <div className="mt-2 flex gap-1">{may && <form action={closeQuoteRequest}><input type="hidden" name="request_id" value={r.id} /><SubmitButton variant="secondary" pending="…">{tr("Close without choosing")}</SubmitButton></form>}{r.status === "awarded" && ctx.has("create", "purchasing") && <ButtonLink href="/purchasing/new">{tr("Raise a requisition")}</ButtonLink>}</div></>
  );
}
