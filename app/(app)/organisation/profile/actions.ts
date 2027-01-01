"use server";
import { notChangedSince } from "@/lib/stale";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { fail, run, str } from "@/lib/flash";
import { parseMinor } from "@/lib/rules/money";

const P = "/organisation/profile";
export async function saveProfile(f: FormData) {
  const ctx = await requireCtx();
  return run(P, P, "Company profile saved.", async () => {
    if (!ctx.has("configure", "organisation")) fail("You don't have permission to change company settings.");
    const name = str(f, "name"), country = str(f, "country").toUpperCase(), zone = str(f, "timezone"), month = Number(str(f, "year_starts")), till = parseMinor(str(f, "tolerance") || "0");
    if (name.length < 2 || name.length > 120) fail("Give the company's name (2 to 120 characters).");
    if (!/^[A-Z]{2}$/.test(country)) fail("Use the two-letter country code, such as US.");
    try { new Intl.DateTimeFormat("en", { timeZone: zone }); } catch { fail("That time zone isn't known. Use one like America/New_York."); }
    if (!zone || !(month >= 1 && month <= 12)) fail("Choose the month your financial year starts.");
    if (!till.ok || till.value < 0) return fail("Enter the allowed difference as an amount, such as 5.00.");
    await asUser(ctx.user.id, async (db) => {
      await notChangedSince(db, "companies", ctx.companyId, ctx.companyId, f);
      const r = await db.one("update companies set name = $2, industry = $3, operating_model = $4, country = $5, timezone = $6, fiscal_year_start_month = $7, till_tolerance_minor = $8 where id = $1 returning id",
        [ctx.companyId, name, str(f, "industry"), str(f, "model"), country, zone, month, till.value]);
      if (!r) fail("You don't have permission to change company settings.");
    });
  });
}
