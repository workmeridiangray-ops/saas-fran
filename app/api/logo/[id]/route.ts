import { NextResponse } from "next/server";
import { asUser } from "@/lib/db";
import { currentSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
/** A company's logo, for its own members. The address changes with each new logo, so browsers may keep it. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await currentSession(), { id } = await params; if (!s || s.pending2fa || !/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const row = await asUser(s.id, (db) => db.one<{ logo: Buffer; logo_type: string }>("select logo, logo_type from company_branding where company_id = $1 and logo is not null", [id])); if (!row) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(row.logo), { headers: { "Content-Type": row.logo_type, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400", "Content-Security-Policy": "sandbox" } });
}
