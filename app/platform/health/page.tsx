import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asService } from "@/lib/db";
import { requireStaff } from "@/lib/platform";
import { cardPayments } from "@/lib/billing/provider";
import { JOBS } from "@/lib/jobs";
import { Alert, PageHeader, Panel, Status, TableWrap, Td, Th } from "@/components/ui";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { dateLocale, fmtDateTime } from "@/lib/format";
import { resendMail } from "./actions";

export const generateMetadata = pageTitle("Health");
export const dynamic = "force-dynamic";

export default async function Health({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale(); await requireStaff(); const { ok, err } = await searchParams;
  const d = await asService(async (db) => ({
    jobs: await db.q<{ job: string; started_at: string; finished_at: string | null; ok: boolean | null; quiet: string; problem: string | null; failed_at: string | null; fails: string }>(
      `select r.job, r.started_at, r.finished_at, r.ok, extract(epoch from now() - r.started_at) / 60 quiet, f.problem, f.started_at failed_at, (select count(*) from job_runs n where n.job = r.job and n.ok is false and n.started_at > now() - interval '7 days') fails
         from (select distinct on (job) * from job_runs order by job, started_at desc) r left join lateral (select problem, started_at from job_runs x where x.job = r.job and x.ok is false order by started_at desc limit 1) f on true`),
    mail: await db.q<{ id: string; to_email: string; subject: string; created_at: string; attempts: number; problem: string | null }>("select id, to_email, subject, created_at, attempts, problem from identity.outbox where sent_at is null and attempts > 0 and created_at > now() - interval '14 days' order by id desc limit 50"),
    hooks: await db.q<{ company_id: string; company: string; failing: string; dead: string; reason: string | null }>(
      `select c.id company_id, c.name company, count(*) filter (where w.status = 'failed') failing, count(*) filter (where w.status = 'dead') dead, (array_agg(w.last_error order by w.id desc) filter (where w.last_error is not null))[1] reason
         from webhook_deliveries w join companies c on c.id = w.company_id where w.status in ('failed','dead') and w.created_at > now() - interval '7 days' group by c.id order by count(*) desc limit 20`),
    reports: await db.q<{ company_id: string; company: string; detail: string | null; at: string }>("select c.id company_id, c.name company, r.detail, r.at from report_runs r join companies c on c.id = r.company_id where r.status = 'failed' and r.at > now() - interval '7 days' order by r.at desc limit 20"),
    size: (await db.one<{ db: string; files: string; n: string }>("select pg_database_size(current_database()) db, (select coalesce(sum(size_bytes),0) from attachments) files, (select count(*) from attachments) n"))!,
    big: await db.q<{ id: string; name: string; files: string }>("select c.id, c.name, sum(a.size_bytes) files from attachments a join companies c on c.id = a.company_id group by c.id order by 3 desc limit 5") }));
  const mb = (n: string) => `${(Number(n) / 1048576).toLocaleString(dateLocale(), { maximumFractionDigits: 1 })} MB`, late = Object.entries(JOBS).filter(([k, j]) => { const r = d.jobs.find((x) => x.job === k); return !r || Number(r.quiet) > j.quietMinutes; });
  const set: [string, boolean, string][] = [[tr("Email"), !!process.env.SMTP_URL, tr("Without it, no invitation, reset link or reminder reaches anyone.")], [tr("Card payments"), cardPayments(), tr("Without it, customers pay by bank transfer and you record it.")], [tr("Your details on invoices"), !!process.env.INVOICE_SELLER, tr("Your legal name, address and tax number.")]];
  return (
    <>
      <PageHeader title={tr("Health")} description={tr("The work that runs on its own, and what didn't get through.")} /><Flash ok={ok} err={err} />
      <div className="mb-3 max-w-prose space-y-1">{late.length > 0 && <Alert tone="danger" title={tr("Not running as they should: {0}", late.map(([, j]) => tr(j.label)).join(", "))}>{tr("Check the scheduler that calls the two addresses in docs/OPERATIONS.md.")}</Alert>}
        {process.env.WEBHOOK_ALLOW_PRIVATE === "1" && <Alert tone="danger" title={tr("Webhooks may reach private addresses")}>{tr("WEBHOOK_ALLOW_PRIVATE is a setting for tests. Remove it here.")}</Alert>}</div>
      <TableWrap label={tr("Background jobs")}><thead><tr><Th>{tr("Job")}</Th><Th>{tr("Last run")}</Th><Th>{tr("Result")}</Th><Th num>{tr("Failures in 7 days")}</Th><Th>{tr("Latest failure")}</Th></tr></thead>
        <tbody>{Object.entries(JOBS).map(([k, j]) => { const r = d.jobs.find((x) => x.job === k), slow = late.some(([x]) => x === k); return <tr key={k}><Td className="font-medium">{tr(j.label)}</Td><Td>{r ? `${fmtDateTime(r.started_at)} UTC` : "—"}</Td><Td>{!r ? <Status tone="warn">{tr("Never ran")}</Status> : r.ok === false ? <Status tone="danger">{tr("Failed")}</Status> : slow ? <Status tone="warn">{tr("Overdue")}</Status> : r.ok === null ? <Status tone="info">{tr("Running")}</Status> : <Status tone="ok">{tr("OK")}</Status>}</Td><Td num>{r?.fails ?? "0"}</Td><Td className="max-w-[24rem] break-words text-xs text-muted">{r?.failed_at ? `${fmtDateTime(r.failed_at)} UTC: ${r.problem}` : "—"}</Td></tr>; })}</tbody></TableWrap>
      <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
        <Panel title={tr("Emails that didn't go out")}>{d.mail.length === 0 ? <p className="text-sm text-muted">{tr("None.")}</p> : <ul className="divide-y divide-line">{d.mail.map((x) => <li key={x.id} className="flex items-start justify-between gap-2 py-1.5 text-sm"><span className="min-w-0"><span className="block break-words font-medium">{x.subject}</span><span className="block break-all text-xs text-muted">{x.to_email} · {fmtDateTime(x.created_at)} UTC · {tr("tried {0} times", x.attempts)}</span>{x.problem && <span className="block break-words text-xs text-danger">{x.problem}</span>}</span>
          <form action={resendMail}><input type="hidden" name="id" value={x.id} /><SubmitButton variant="secondary" pending="…">{tr("Send again")}<span className="sr-only"> {x.subject}</span></SubmitButton></form></li>)}</ul>}</Panel>
        <Panel title={tr("Customers' webhooks that fail")}>{d.hooks.length === 0 ? <p className="text-sm text-muted">{tr("None.")}</p> : <ul className="divide-y divide-line">{d.hooks.map((x) => <li key={x.company_id} className="py-1.5 text-sm"><Link className="font-medium text-brand" href={`/platform/companies/${x.company_id}`}>{x.company}</Link><span className="block text-xs text-muted">{tr("{0} being tried again, {1} given up", x.failing, x.dead)}</span>{x.reason && <span className="block break-words text-xs">{x.reason}</span>}</li>)}</ul>}</Panel>
        <Panel title={tr("Scheduled reports that failed")}>{d.reports.length === 0 ? <p className="text-sm text-muted">{tr("None.")}</p> : <ul className="divide-y divide-line">{d.reports.map((x, i) => <li key={i} className="py-1.5 text-sm"><Link className="font-medium text-brand" href={`/platform/companies/${x.company_id}`}>{x.company}</Link><span className="block text-xs text-muted">{fmtDateTime(x.at)} UTC</span>{x.detail && <span className="block break-words text-xs">{x.detail}</span>}</li>)}</ul>}</Panel>
        <Panel title={tr("Storage")}><dl className="text-sm"><div className="flex justify-between gap-2 py-0.5"><dt>{tr("Database, files included")}</dt><dd className="num">{mb(d.size.db)}</dd></div><div className="flex justify-between gap-2 py-0.5"><dt>{tr("Files: {0}", d.size.n)}</dt><dd className="num">{mb(d.size.files)}</dd></div></dl>
          {d.big.length > 0 && <><h3 className="mt-1 text-xs font-semibold text-muted">{tr("Largest")}</h3><ul className="text-sm">{d.big.map((x) => <li key={x.id} className="flex justify-between gap-2 py-0.5"><Link className="text-brand" href={`/platform/companies/${x.id}`}>{x.name}</Link><span className="num">{mb(x.files)}</span></li>)}</ul></>}</Panel>
        <Panel title={tr("Settings on the server")}><ul className="divide-y divide-line">{set.map(([l, on, why]) => <li key={l} className="flex items-start justify-between gap-2 py-1 text-sm"><span>{l}{!on && <span className="block text-xs text-muted">{why}</span>}</span><Status tone={on ? "ok" : "warn"}>{on ? tr("Set up") : tr("Not set up")}</Status></li>)}</ul><p className="mt-1 text-xs text-muted">{tr("These are set where the app is hosted, never here, so no password is kept in the database.")}</p></Panel>
      </div>
    </>
  );
}
