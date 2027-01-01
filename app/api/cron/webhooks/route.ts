import { NextResponse } from "next/server";
import { asService } from "@/lib/db";
import { deliverDue } from "@/lib/integrations/deliver";
import { cronAllowed, runJobs } from "@/lib/jobs";
import { retryMail } from "@/lib/mail";

export const dynamic = "force-dynamic";
/** Sends webhooks, tries failed emails again and writes the repeating tasks and inspections that are due. Run every minute: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/cron/webhooks`. */
export async function POST(req: Request) {
  if (!cronAllowed(req)) return new NextResponse("Unauthorized", { status: 401 });
  const { out, failed } = await runJobs({
    webhooks: () => deliverDue(),
    tasks: () => asService(async (db) => (await db.one<{ n: number }>("select app.run_task_schedules() n"))!.n),   // every minute, because midnight comes at a different time for each branch
    visits: () => asService(async (db) => (await db.one<{ n: number }>("select app.run_inspection_schedules() n"))!.n),
    mail: () => retryMail(),
  });
  return NextResponse.json({ ...(out.webhooks as object | null), tasks: out.tasks, visits: out.visits, mail: out.mail, ...(failed.length > 0 && { failed }) }, { status: failed.length ? 500 : 200 });
}
