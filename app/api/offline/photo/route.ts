import { NextResponse } from "next/server";
import { asUser, friendly } from "@/lib/db";
import { checkUpload } from "@/lib/files";
import { deviceCtx, refuse } from "@/lib/offline/api";

export const dynamic = "force-dynamic";
/** A photo taken during an offline inspection, attached to the finding it belongs to. Keyed, so a retry never attaches it twice. */
export async function POST(req: Request) {
  const ctx = await deviceCtx(req); if (ctx instanceof NextResponse) return ctx;
  const f = await req.formData().catch(() => null), file = f?.get("file"), finding = String(f?.get("finding") ?? ""), key = String(f?.get("key") ?? "");
  if (!(file instanceof File) || !/^[0-9a-f-]{36}$/i.test(finding) || !/^[0-9a-f-]{36}$/i.test(key)) return refuse("That photo can't be read.", 422);
  const bytes = new Uint8Array(await file.arrayBuffer()), chk = checkUpload(file.name, bytes); if (!chk.ok) return refuse(chk.error, 422);
  if (!chk.type.startsWith("image/")) return refuse("Only photos can be added here.", 422);
  try {
    await asUser(ctx.user.id, async (db) => {
      if (await db.one("select 1 from attachments where client_key = $1", [key])) return;
      await db.q("insert into attachments(company_id, subject_table, subject_id, filename, content_type, size_bytes, data, uploaded_by, client_key) values ($1,'findings',$2,$3,$4,$5,$6,$7,$8)", [ctx.companyId, finding, chk.safeName, chk.type, bytes.length, Buffer.from(bytes), ctx.user.id, key]);
    });
    return NextResponse.json({ ok: true });
  } catch (e) { return refuse(friendly(e), 422); }
}
