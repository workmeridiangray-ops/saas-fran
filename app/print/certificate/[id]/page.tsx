import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { PrintButton } from "@/components/ui/PrintButton";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";
export const generateMetadata = pageTitle("Certificate");

export default async function Certificate({ params }: { params: Promise<{ id: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { module: "training", what: tr("training") }); if (denied) return denied;
  const { id } = await params; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await asUser(ctx.user.id, (db) => db.one<{ who: string; title: string; score: number | null; completed_at: string; expires_at: string | null; course_id: string; expired: boolean }>("select coalesce(nullif(p.display_name,''), p.email) who, c.title, e.score, e.completed_at, e.expires_at, c.id course_id, coalesce(e.expires_at < now(), false) expired from enrolments e join courses c on c.id = e.course_id join profiles p on p.id = e.user_id where e.id = $1 and e.company_id = $2 and e.status = 'passed'", [id, ctx.companyId]));
  if (!c) notFound(); const tz = ctx.company.timezone;
  return (
    <div className="mx-auto max-w-[60rem] p-2 print:max-w-none print:p-0"><style>{"@page { size: A4 landscape; margin: 12mm }"}</style>
      <div className="mb-2 flex items-center justify-between gap-1 print:hidden"><Link href={`/training/${c.course_id}`} className="inline-flex min-h-touch items-center text-sm font-medium text-brand">{tr("Back")}</Link><PrintButton /></div>
      {c.expired && <p className="mb-2 rounded-md border border-danger bg-danger-bg p-1.5 text-sm text-danger print:hidden">{tr("This certificate has expired.")}</p>}
      <main className="border-4 border-double border-brand bg-surface px-4 py-8 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}{ctx.branding.logo && <img src={`/api/logo/${ctx.companyId}?v=${ctx.branding.logo}`} alt="" className="mx-auto mb-2 h-8 w-auto max-w-[16rem] object-contain" />}
        <p className="font-semibold">{ctx.company.name}</p><h1 className="mt-4 text-[2.25rem] font-semibold leading-tight">{tr("Certificate of completion")}</h1>
        <p className="mt-4 text-muted">{tr("This certifies that")}</p><p className="mt-1 text-2xl font-semibold">{c.who}</p><p className="mt-3 text-muted">{tr("has completed")}</p><p className="mt-1 text-xl font-semibold">{c.title}</p>
        <dl className="mx-auto mt-6 flex max-w-[40rem] flex-wrap justify-center gap-6 text-sm">{([[tr("Completed"), fmtDate(c.completed_at, tz)], ...(c.score !== null ? [[tr("Score"), `${c.score}%`]] : []), [tr("Valid until"), c.expires_at ? fmtDate(c.expires_at, tz) : tr("No expiry")], [tr("Certificate number"), id.slice(0, 8).toUpperCase()]] as [string, string][]).map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>)}</dl>
      </main>
    </div>
  );
}
