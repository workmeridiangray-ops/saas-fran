import { NextResponse } from "next/server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { toCsv } from "@/lib/csv";
import { accountingRows, asked } from "@/lib/accounting";
import { HEADERS } from "@/lib/rules/accounting";
import { period } from "@/lib/rules/fiscal";
import { todayIn } from "@/lib/format";

export const dynamic = "force-dynamic";
/** Balanced journal lines for an accounting package. */
export async function GET(req: Request) {
  const ctx = await requireCtx(), u = new URL(req.url).searchParams;
  if (!ctx.modules.includes("royalties") || !ctx.has("export", "royalties")) return new NextResponse("You don't have permission to export this", { status: 403 });
  const p = asked(u.get("from"), u.get("until"), period("last_month", todayIn(ctx.company.timezone)));
  const { rows } = await asUser(ctx.user.id, (db) => accountingRows(db, ctx, p.from, p.to));
  await asUser(ctx.user.id, (db) => db.q("insert into report_runs(company_id, kind, trigger, run_by, row_count, status) values ($1,'accounting','manual',$2,$3,'ok')", [ctx.companyId, ctx.user.id, rows.length])).catch(() => undefined);   // export history, for those who may have one
  return new NextResponse(toCsv(HEADERS, rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="accounting-${p.from}-${p.until}.csv"`, "Cache-Control": "private, no-store" } });
}
