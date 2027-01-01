import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { asService } from "@/lib/db";
import { deliverDue } from "@/lib/integrations/deliver";

export const dynamic = "force-dynamic";
/** Sends webhooks and writes the repeating tasks that are due. Run every minute: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/cron/webhooks`. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? ""; const got = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!(secret.length >= 16 && got.length === secret.length && timingSafeEqual(Buffer.from(got), Buffer.from(secret)))) return new NextResponse("Unauthorized", { status: 401 });
  const tasks = (await asService((db) => db.one<{ n: number }>("select app.run_task_schedules() n")))!.n;   // every minute, because midnight comes at a different time for each branch
  return NextResponse.json({ ...(await deliverDue()), tasks });
}
