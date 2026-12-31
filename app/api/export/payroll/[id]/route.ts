import { NextResponse } from "next/server";
import { asUser } from "@/lib/db";
import { currentSession } from "@/lib/auth/session";
import { toCsv } from "@/lib/csv";
import { decimalHours } from "@/lib/rules/time";

export const dynamic = "force-dynamic";
/** One line per person for the payroll provider. Row-level security decides: only someone who may see pay gets past the check. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession(); const { id } = await params; if (!s || s.pending2fa) return new NextResponse("Sign in required", { status: 401 }); if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Unknown pay run", { status: 404 });
  const d = await asUser(s.id, async (db) => { const run = await db.one<{ number: string; status: string; from: string; to: string; currency: string }>("select r.number, r.status, r.from_date::text \"from\", r.to_date::text \"to\", c.currency from pay_runs r join companies c on c.id = r.company_id where r.id = $1 and app.sees_pay(r.company_id)", [id]);
    return run && { run, rows: await db.q<Record<string, string | number | null>>("select n.staff_no, p.display_name, p.email, l.* from pay_lines l join pay_runs r on r.id = l.run_id left join staff_numbers n on n.company_id = l.company_id and n.user_id = l.user_id left join profiles p on p.id = l.user_id where l.run_id = $1 order by p.display_name", [id]) }; });
  if (!d) return new NextResponse("Unknown pay run", { status: 404 }); if (!["approved", "paid"].includes(d.run.status)) return new NextResponse("Approve the pay run before exporting it", { status: 409 });
  const m = (v: unknown) => (Number(v) / 100).toFixed(2), h = (v: unknown) => decimalHours(Number(v));
  const csv = toCsv(["Pay run", "From", "To", "Staff number", "Name", "Email", "Regular hours", "Overtime hours", "Paid leave hours", "Regular pay", "Overtime pay", "Leave pay", "Salary", "Adjustments", "Gross pay", "Currency"], d.rows.map((r) => [d.run.number, d.run.from, d.run.to, r.staff_no, r.display_name, r.email, h(r.regular_minutes), h(r.overtime_minutes), h(r.leave_minutes), m(r.hourly_minor), m(r.overtime_minor), m(r.leave_minor), m(r.salary_minor), m(r.adjust_minor), m(r.gross_minor), d.run.currency]));
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${d.run.number}.csv"`, "Cache-Control": "private, no-store" } });
}
