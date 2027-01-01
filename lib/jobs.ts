import { timingSafeEqual } from "node:crypto";
import { asService } from "@/lib/db";

/** The background jobs, and how long one may be quiet before something is wrong with the scheduler. */
export const JOBS: Record<string, { label: string; quietMinutes: number }> = {
  webhooks: { label: "Webhooks", quietMinutes: 10 }, tasks: { label: "Repeating tasks", quietMinutes: 10 }, visits: { label: "Repeating inspections", quietMinutes: 10 }, mail: { label: "Emails that failed", quietMinutes: 10 },
  renewals: { label: "Renewals and invoices", quietMinutes: 26 * 60 }, escalations: { label: "Escalations", quietMinutes: 26 * 60 }, franchise: { label: "Agreement and licence reminders", quietMinutes: 26 * 60 }, maintenance: { label: "Equipment servicing", quietMinutes: 26 * 60 }, skills: { label: "Skills to check again", quietMinutes: 26 * 60 }, training: { label: "Training by role", quietMinutes: 26 * 60 }, invoice_mail: { label: "Invoice emails", quietMinutes: 26 * 60 }, purged: { label: "Closed companies deleted", quietMinutes: 26 * 60 }, reports: { label: "Scheduled reports", quietMinutes: 26 * 60 },
};
export const cronAllowed = (req: Request) => { const secret = process.env.CRON_SECRET ?? "", got = (req.headers.get("authorization") ?? "").replace(/^Bearer /, ""); return secret.length >= 16 && got.length === secret.length && timingSafeEqual(Buffer.from(got), Buffer.from(secret)); };

/** Runs the jobs one after another and writes down how each went. One that fails never stops the next, and never undoes the one before. */
export async function runJobs(list: Record<string, () => Promise<unknown>>): Promise<{ out: Record<string, unknown>; failed: string[] }> {
  const out: Record<string, unknown> = {}, failed: string[] = [];
  for (const [job, fn] of Object.entries(list)) {
    const id = (await asService((db) => db.one<{ id: string }>("insert into job_runs(job) values ($1) returning id", [job])))!.id;
    let problem: string | null = null;
    try { out[job] = await fn(); } catch (e) { console.error(`[job] ${job}`, e); problem = (e as Error).message.slice(0, 500); failed.push(job); out[job] = null; }
    await asService((db) => db.q("update job_runs set finished_at = now(), ok = $2, detail = $3, problem = $4 where id = $1", [id, problem === null, JSON.stringify(out[job] ?? null), problem]));
  }
  return { out, failed };
}
/** Two weeks of runs, and every failure for three months. */
export const tidyRuns = () => asService((db) => db.q("delete from job_runs where started_at < now() - case when ok then interval '14 days' else interval '90 days' end"));
