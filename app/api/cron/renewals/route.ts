import { NextResponse } from "next/server";
import { asService } from "@/lib/db";
import { deliverDue } from "@/lib/integrations/deliver";
import { cronAllowed, runJobs, tidyRuns } from "@/lib/jobs";
import { mailInvoices } from "@/lib/billing/mail";
import { runDueReports } from "@/lib/reports-schedule";

export const dynamic = "force-dynamic";
/** Renews subscriptions, issues invoices, suspends non-payers, and deletes companies past their retention period.
 * Run daily from a scheduler: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/cron/renewals`. Idempotent.
 * Answers 500 when any job failed, so the scheduler notices; the others have still run, and /platform/health says which. */
export async function POST(req: Request) {
  if (!cronAllowed(req)) return new NextResponse("Unauthorized", { status: 401 });
  const days = Math.max(30, Number(process.env.RETENTION_DAYS ?? 90) || 90), count = (sql: string, p: unknown[] = []) => () => asService(async (db) => (await db.one<{ n: number }>(sql, p))!.n);
  const { out, failed } = await runJobs({
    renewals: count("select app.run_renewals() n"), escalations: count("select app.run_escalations() n"), franchise: count("select app.run_franchise_housekeeping() n"), maintenance: count("select app.run_maintenance() n"), skills: count("select app.remind_skills() n"), training: count("select app.run_training() n"),
    invoice_mail: () => mailInvoices(),   // after renewals, so today's invoices go out today
    purged: count("select app.purge_closed_companies($1) n", [days]),   // closed companies past their retention period
    webhooks: () => deliverDue(100), reports: () => runDueReports(),
  });
  await tidyRuns();
  return NextResponse.json({ ...out, ...(failed.length > 0 && { failed }) }, { status: failed.length ? 500 : 200 });
}
