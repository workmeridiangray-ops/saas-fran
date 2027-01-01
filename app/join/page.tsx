import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { Status } from "@/components/ui";
import { Field, FormCard } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { fmtDate } from "@/lib/format";
import { askToJoin } from "./actions";

export const generateMetadata = pageTitle("Join a company");

export default async function Join({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const u = await requireUser(), { ok, err } = await searchParams, mine = await asUser(u.id, (db) => db.q<{ id: string; company: string; status: string; created_at: string }>("select id, company, status, created_at from public.my_join_requests() order by created_at desc"));
  return (
    <main className="mx-auto max-w-form space-y-2 p-3 pt-6">
      <h1 className="text-2xl font-semibold">{tr("Join a company")}</h1>
      <p className="text-sm text-muted">{tr("Type the code from your manager. If they invited you by email instead, open the link in that email.")}</p>
      <Flash ok={ok} err={err} />
      <FormCard><form action={askToJoin} className="space-y-2"><Field label={tr("Company code")} name="code" required autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder="ABCD-EFGH-JKLM" /><Field label={tr("Who you are (optional)")} name="note" maxLength={500} placeholder={tr("I work at the High Street branch")} /><SubmitButton className="w-full" pending={tr("Sending…")}>{tr("Ask to join")}</SubmitButton></form></FormCard>
      {mine.length > 0 && <section aria-label={tr("Your requests")} className="rounded-lg border border-line bg-surface p-3"><h2 className="text-base font-semibold">{tr("Your requests")}</h2><ul className="divide-y divide-line">{mine.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span><span className="font-medium">{r.company}</span><span className="block text-xs text-muted">{tr("Asked on {0}", fmtDate(r.created_at))}</span></span><Status tone={r.status === "pending" ? "info" : r.status === "approved" ? "ok" : "danger"}>{r.status === "pending" ? tr("Waiting for an answer") : r.status === "approved" ? tr("Access removed") : tr("Declined")}</Status></li>)}</ul></section>}
      <p className="text-sm"><Link className="inline-flex min-h-touch items-center font-medium text-brand" href="/workspaces">{tr("Back to your workspaces")}</Link></p>
    </main>
  );
}
