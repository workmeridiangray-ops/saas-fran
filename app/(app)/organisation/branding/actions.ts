"use server";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str } from "@/lib/flash";
import { checkUpload } from "@/lib/files";
import { isAcceptableBrand } from "@/lib/design/contrast";

const PAGE = "/organisation/branding";
export async function saveBranding(f: FormData) {
  const ctx = await requireCtx();
  return run(PAGE, PAGE, "Saved. Everyone in the company sees it from the next page they open.", async () => {
    const colour = f.get("own") === "on" ? str(f, "colour").toLowerCase() : null, file = f.get("logo");
    if (colour !== null) { if (!/^#[0-9a-f]{6}$/.test(colour)) fail("Choose a colour."); if (!isAcceptableBrand(colour)) fail("That colour is too light to read on buttons and links. Choose a darker one."); }
    let logo: Uint8Array | null = null, type: string | null = null;
    if (file instanceof File && file.size > 0) { if (file.size > 524288) fail("The logo can be up to 512 KB."); logo = new Uint8Array(await file.arrayBuffer()); const c = checkUpload(file.name, logo); if (!c.ok) fail(c.error); else { if (!["image/png", "image/jpeg", "image/webp"].includes(c.type)) fail("Use a PNG, JPG or WebP picture for the logo."); type = c.type; } }
    await asUser(ctx.user.id, (db) => db.q(`insert into company_branding(company_id, colour, logo, logo_type) values ($1,$2,$3,$4) on conflict (company_id) do update set colour = excluded.colour,
      logo = case when $5 then null else coalesce(excluded.logo, company_branding.logo) end, logo_type = case when $5 then null else coalesce(excluded.logo_type, company_branding.logo_type) end, updated_at = now()`, [ctx.companyId, colour, logo && Buffer.from(logo), type, f.get("remove") === "on"]));
  });
}
