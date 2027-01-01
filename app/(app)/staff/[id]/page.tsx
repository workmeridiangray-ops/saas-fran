import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { saveContact, saveJob, savePrivate, startJoining, startLeaving, tickStep, untickStep } from "../actions";
import { Attachments } from "@/components/records/Attachments";
import { Field, Select, TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { Alert, PageHeader, Panel, Status } from "@/components/ui";
import { fmtDate, titleCase, todayIn } from "@/lib/format";

export const generateMetadata = pageTitle("Staff record");
interface Step { id: string; kind: string; title: string; done_at: string | null; who: string | null }

export default async function StaffPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "people", { module: "people", what: tr("staff records") }); if (denied) return denied;
  const { id } = await params; const { ok, err } = await searchParams; if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await asUser(ctx.user.id, async (db) => {
    const p = await db.one<{ name: string; email: string; status: string; branches: string | null; roles: string | null; job_title: string; employment: string; started_on: string | null; ends_on: string | null }>("select name, email, status, branches, roles, job_title, employment, started_on::text, ends_on::text from public.staff_directory($1) where user_id = $2", [ctx.companyId, id]);
    if (!p) return null; const at = [ctx.companyId, id];
    return { p, may: (await db.one<{ edit: boolean; alone: boolean }>("select app.has_perm_over($1, 'people', 'edit', $2) edit, app.sole_member($1) alone", at))!,
      contact: await db.one<{ phone: string; emergency_name: string; emergency_phone: string; emergency_relation: string }>("select phone, emergency_name, emergency_phone, emergency_relation from staff_contacts where company_id = $1 and user_id = $2", at),
      priv: await db.one<{ id: string; address: string; born_on: string | null }>("select id, address, born_on::text from staff_private where company_id = $1 and user_id = $2", at),
      steps: await db.q<Step>("select s.id, s.kind, s.title, s.done_at, coalesce(nullif(p.display_name,''), p.email) who from staff_steps s left join profiles p on p.id = s.done_by where s.company_id = $1 and s.user_id = $2 order by s.kind desc, s.position", at),
      training: await db.q<{ id: string; title: string; status: string; expires_at: string | null; expired: boolean }>("select e.id, c.title, e.status, e.expires_at, coalesce(e.expires_at < now(), false) expired from enrolments e join courses c on c.id = e.course_id where e.company_id = $1 and e.user_id = $2 order by c.title", at),
      leave: await db.q<{ id: string; from_date: string; to_date: string; kind: string; status: string }>("select id, from_date::text, to_date::text, kind, status from leave_requests where company_id = $1 and user_id = $2 and to_date >= current_date and status in ('pending','approved') order by from_date limit 10", at) }; });
  if (!d) notFound(); const { p } = d, me = id === ctx.user.id, edit = d.may.edit && ctx.has("edit", "people"), run = edit && (!me || d.may.alone), left = p.ends_on !== null && p.ends_on < todayIn(ctx.company.timezone);
  const user = <input type="hidden" name="user_id" value={id} />, facts = (rows: [string, React.ReactNode][]) => <dl className="space-y-1 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right">{v || "—"}</dd></div>)}</dl>;
  const list = (kind: "joining" | "leaving") => { const steps = d.steps.filter((s) => s.kind === kind), open = steps.filter((s) => !s.done_at).length, title = kind === "joining" ? tr("Joining checklist") : tr("Leaving checklist"), begin = kind === "joining" ? startJoining : startLeaving;
    if (!steps.length && !run) return null;
    return <Panel title={steps.length ? `${title} · ${steps.length - open}/${steps.length}` : title}>{steps.length > 0 && <ul className="divide-y divide-line">{steps.map((s) => <li key={s.id} className="flex items-center justify-between gap-2 py-1 text-sm"><span><span className={s.done_at ? "text-muted line-through" : "font-medium"}>{s.title}</span>{s.done_at && <span className="block text-xs text-muted">{tr("Done {0} by {1}", fmtDate(s.done_at, ctx.company.timezone), s.who ?? "—")}</span>}</span>
      {run && <form action={s.done_at ? untickStep : tickStep}>{user}<input type="hidden" name="id" value={s.id} /><SubmitButton variant="secondary" pending="…" aria-label={s.done_at ? tr("Reopen: {0}", s.title) : tr("Mark done: {0}", s.title)}>{s.done_at ? tr("Reopen") : tr("Done")}</SubmitButton></form>}</li>)}</ul>}
      {run && open === 0 && <form action={begin} className="mt-1">{user}<SubmitButton variant="secondary" pending={tr("Starting…")}>{steps.length ? tr("Start again") : kind === "joining" ? tr("Start joining checklist") : tr("Start leaving checklist")}</SubmitButton></form>}</Panel>; };
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/staff" className="text-brand underline">{tr("Staff records")}</Link> / {p.name}</nav>
      <PageHeader title={p.name} description={[p.job_title, p.roles?.split(", ").map((r) => tr(r)).join(", "), p.branches ?? tr("Whole company"), p.email].filter(Boolean).join(" · ")} actions={p.status !== "active" ? <Status tone="neutral">{tr("Suspended")}</Status> : undefined} />
      <Flash ok={ok} err={err} />
      {left && p.status === "active" && <div className="mb-3"><Alert tone="warn" title={tr("{0} left on {1} but can still sign in", p.name, fmtDate(p.ends_on))}>{ctx.has("edit", "users") ? <Link className="font-medium text-brand" href="/people">{tr("Suspend their access")}</Link> : tr("Ask someone who manages access to suspend them.")}</Alert></div>}
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={tr("Job")}>{edit ? <form action={saveJob} className="space-y-1.5">{user}<Field label={tr("Job title")} name="job_title" defaultValue={p.job_title} maxLength={120} /><Select label={tr("Employment")} name="employment" defaultValue={p.employment} options={["full_time", "part_time", "temporary", "contractor"].map((v) => ({ value: v, label: tr(titleCase(v)) }))} /><div className="grid grid-cols-2 gap-1.5"><Field label={tr("First day")} name="started_on" type="date" defaultValue={p.started_on ?? ""} /><Field label={tr("Last day")} name="ends_on" type="date" defaultValue={p.ends_on ?? ""} /></div><SubmitButton pending={tr("Saving…")}>{tr("Save job details")}</SubmitButton></form>
          : facts([[tr("Job title"), p.job_title], [tr("Employment"), tr(titleCase(p.employment))], [tr("First day"), p.started_on && fmtDate(p.started_on)], [tr("Last day"), p.ends_on && fmtDate(p.ends_on)]])}</Panel>
        {d.contact && <Panel title={tr("Contact details")}><form action={saveContact} className="space-y-1.5">{user}<Field label={tr("Phone")} name="phone" type="tel" defaultValue={d.contact.phone} /><Field label={tr("In an emergency, call")} name="emergency_name" defaultValue={d.contact.emergency_name} /><div className="grid grid-cols-2 gap-1.5"><Field label={tr("Their phone")} name="emergency_phone" type="tel" defaultValue={d.contact.emergency_phone} /><Field label={tr("Relationship")} name="emergency_relation" defaultValue={d.contact.emergency_relation} /></div><p className="text-xs text-muted">{tr("Seen by this person and the managers who look after them.")}</p><SubmitButton pending={tr("Saving…")}>{tr("Save contact details")}</SubmitButton></form></Panel>}
        {list("joining")}{list("leaving")}
        <Panel title={tr("Training")}>{d.training.length === 0 ? <p className="text-sm text-muted">{tr("No training to show.")}</p> : <ul className="divide-y divide-line">{d.training.map((t) => <li key={t.id} className="flex items-center justify-between gap-2 py-1 text-sm"><span>{t.status === "passed" ? <Link className="font-medium text-brand" href={`/print/certificate/${t.id}`}>{t.title}</Link> : t.title}{t.expires_at && <span className="block text-xs text-muted">{tr("Valid until {0}", fmtDate(t.expires_at, ctx.company.timezone))}</span>}</span><Status tone={t.expired || t.status === "failed" ? "danger" : t.status === "passed" ? "ok" : "info"}>{t.expired ? tr("Expired") : t.status === "assigned" ? tr("To do") : tr(titleCase(t.status))}</Status></li>)}</ul>}</Panel>
        <Panel title={tr("Time off coming up")}>{d.leave.length === 0 ? <p className="text-sm text-muted">{tr("None planned.")}</p> : <ul className="divide-y divide-line">{d.leave.map((l) => <li key={l.id} className="flex justify-between py-1 text-sm"><span>{tr("{0} to {1}", fmtDate(l.from_date), fmtDate(l.to_date))}</span><Status tone={l.status === "approved" ? "ok" : "info"}>{tr(titleCase(l.status))}</Status></li>)}</ul>}</Panel>
        {d.priv && <><Panel title={tr("Private details")}><form action={savePrivate} className="space-y-1.5">{user}<TextArea label={tr("Home address")} name="address" rows={2} defaultValue={d.priv.address} /><Field label={tr("Date of birth")} name="born_on" type="date" defaultValue={d.priv.born_on ?? ""} /><p className="text-xs text-muted">{tr("Seen only by this person and people allowed to see sensitive staff information.")}</p><SubmitButton pending={tr("Saving…")}>{tr("Save private details")}</SubmitButton></form></Panel>
          <Attachments ctx={ctx} table="staff_private" id={d.priv.id} back={`/staff/${id}`} title={tr("Contracts and personal documents")} /></>}
      </div>
    </>
  );
}
