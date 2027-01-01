import { NextResponse } from "next/server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { toCsv } from "@/lib/csv";
import { GROUPS, change, compare, measuresFor, type By } from "@/lib/compare";
import { isPeriod, period } from "@/lib/rules/fiscal";
import { todayIn } from "@/lib/format";

export const dynamic = "force-dynamic";
/** The comparison as a file: the same figures, limited to what the person asking may see. */
export async function GET(req: Request) {
  const ctx = await requireCtx(), u = new URL(req.url).searchParams, by = u.get("by") ?? "branch", key = u.get("period") ?? "last_month";
  if (!Object.hasOwn(GROUPS, by) || !isPeriod(key)) return new NextResponse("Unknown comparison", { status: 400 });
  if (!ctx.has("view", "reports") || !ctx.has("export", "reports")) return new NextResponse("You don't have permission to export this", { status: 403 });
  const p = period(key, todayIn(ctx.company.timezone), ctx.company.yearStarts), cols = measuresFor(ctx, by as By), sales = cols.some((c) => c.key === "sales");
  const rows = await asUser(ctx.user.id, async (db) => { const r = await compare(db, ctx, by as By, p); await db.q("insert into report_runs(company_id, kind, trigger, run_by, row_count, status) values ($1,'compare','manual',$2,$3,'ok')", [ctx.companyId, ctx.user.id, r.length]); return r; });
  const csv = toCsv([GROUPS[by as By], "From", "Until", ...cols.map((c) => (c.kind === "money" ? `${c.label} (${ctx.company.currency})` : c.label)), ...(sales ? ["Change %"] : [])],
    rows.map((r) => [r.name ?? "", p.from, p.to, ...cols.map((c) => { const v = r[c.key]; return v === null ? "" : c.kind === "money" ? (v / 100).toFixed(2) : c.kind === "count" ? v : v.toFixed(1); }), ...(sales ? [change(r)?.toFixed(1) ?? ""] : [])]));
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="compare-${by}-${p.from}.csv"`, "Cache-Control": "private, no-store" } });
}
