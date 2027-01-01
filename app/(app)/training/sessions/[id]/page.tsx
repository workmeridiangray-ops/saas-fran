import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { notFound } from "next/navigation";
import { cancelSession, saveAttendance } from "../../actions";
import { PageHeader, Panel, Status } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("Training session");

export default async function SessionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "training", { module: "training", what: tr("training") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const s = await db.one<{ title: string; starts_at: string; minutes: number; place: string; trainer: string; completes: boolean; status: string; branch: string | null; timezone: string | null; course: string | null; course_id: string | null; started: boolean }>("select s.title, s.starts_at, s.minutes, s.place, s.trainer, s.completes, s.status, b.name branch, b.timezone, c.title course, s.course_id, s.starts_at <= now() started from training_sessions s left join branches b on b.id = s.branch_id left join courses c on c.id = s.course_id where s.id = $1 and s.company_id = $2", [id, ctx.companyId]);
    return s ? { s, people: await db.q<{ user_id: string; who: string; status: string }>("select sp.user_id, coalesce(nullif(p.display_name,''), p.email) who, sp.status from session_people sp join profiles p on p.id = sp.user_id where sp.session_id = $1 order by 2", [id]) } : null; });
  if (!d) notFound(); const { s } = d, manage = ctx.has("assign", "training");
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/training/sessions" className="text-brand underline">{tr("Training sessions")}</Link> / {s.title}</nav>
      <PageHeader title={s.title} description={[fmtDateTime(s.starts_at, s.timezone ?? ctx.company.timezone), tr("{0} minutes", s.minutes), s.branch, s.place, s.trainer && tr("with {0}", s.trainer)].filter(Boolean).join(" · ")} actions={<Status tone={s.status === "held" ? "ok" : s.status === "planned" ? "info" : "neutral"}>{s.status === "held" ? tr("Held") : s.status === "planned" ? tr("Planned") : tr("Cancelled")}</Status>} />
      <Flash ok={ok} err={err} />
      {s.course && <p className="mb-2 text-sm">{s.completes ? tr("Attending completes the course:") : tr("Covers the course:")} <Link className="font-medium text-brand" href={`/training/${s.course_id}`}>{s.course}</Link></p>}
      <Panel title={tr("Attendance")} >{manage && s.status !== "cancelled" && s.started ? (
        <form action={saveAttendance} className="max-w-prose space-y-1.5"><input type="hidden" name="id" value={id} /><fieldset><legend className="text-sm text-muted">{tr("Tick everyone who came.")}</legend>{d.people.map((p) => <label key={p.user_id} className="flex min-h-touch items-center gap-1 text-sm"><input type="checkbox" name="came" value={p.user_id} defaultChecked={p.status === "attended"} />{p.who}</label>)}</fieldset><SubmitButton pending={tr("Saving…")}>{tr("Save attendance")}</SubmitButton></form>)
        : <><ul className="max-w-prose divide-y divide-line">{d.people.map((p) => <li key={p.user_id} className="flex justify-between py-1 text-sm"><span>{p.who}</span><span className="text-muted">{p.status === "attended" ? tr("Came") : p.status === "absent" ? tr("Didn't come") : tr("Invited")}</span></li>)}</ul>{manage && s.status === "planned" && <p className="mt-1 text-xs text-muted">{tr("You can record who came once it has started.")}</p>}</>}</Panel>
      {manage && s.status === "planned" && <form action={cancelSession} className="mt-3"><input type="hidden" name="id" value={id} /><SubmitButton variant="danger" pending={tr("Cancelling…")}>{tr("Cancel session")}</SubmitButton></form>}
    </>
  );
}
