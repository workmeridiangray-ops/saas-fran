import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { link } from "@/lib/mail";
import { PrintButton } from "@/components/ui/PrintButton";

export const dynamic = "force-dynamic";
export const generateMetadata = pageTitle("Feedback poster");
export default async function Poster({ params }: { params: Promise<{ id: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "marketing", { module: "marketing", what: tr("customer feedback") }); if (denied) return denied;
  const { id } = await params; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await asUser(ctx.user.id, (db) => db.one<{ token: string; branch: string; question: string; survey_id: string }>("select l.token, b.name branch, s.question, s.id survey_id from survey_links l join branches b on b.id = l.branch_id join surveys s on s.id = l.survey_id where l.id = $1 and l.company_id = $2", [id, ctx.companyId]));
  if (!s) notFound(); const url = link(`/feedback/${s.token}`), svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return (
    <div className="mx-auto max-w-[50rem] p-2 print:max-w-none print:p-0"><style>{"@page { size: A4 portrait; margin: 15mm }"}</style>
      <div className="mb-2 flex items-center justify-between gap-1 print:hidden"><Link href={`/surveys/${s.survey_id}?tab=links`} className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Back")}</Link><PrintButton /></div>
      <main className="rounded-lg border border-line bg-surface px-4 py-8 text-center print:border-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}{ctx.branding.logo && <img src={`/api/logo/${ctx.companyId}?v=${ctx.branding.logo}`} alt="" className="mx-auto mb-3 h-8 w-auto max-w-[16rem] object-contain" />}
        <p className="text-lg font-semibold">{ctx.company.name} · {s.branch}</p><h1 className="mt-4 text-[2.5rem] font-semibold leading-tight">{s.question}</h1><p className="mt-2 text-xl">{tr("Point your phone's camera here to tell us.")}</p>
        <div role="img" aria-label={tr("QR code for {0}", url)} className="mx-auto mt-4 w-[20rem] max-w-full" dangerouslySetInnerHTML={{ __html: svg }} /><p className="mt-3 break-all text-sm text-muted">{url}</p>
      </main></div>);
}
