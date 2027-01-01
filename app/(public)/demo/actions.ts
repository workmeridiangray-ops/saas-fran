"use server";
import { redirect } from "next/navigation";
import { asService } from "@/lib/db";
import { link, sendMail } from "@/lib/mail";

/** Public form: honeypot, length limits and rate limits, like the franchise enquiry. */
export async function bookDemo(f: FormData) {
  const v = (k: string, n: number) => String(f.get(k) ?? "").trim().slice(0, n), bad = (m: string) => redirect(`/demo?err=${encodeURIComponent(m)}`);
  const name = v("name", 120), email = v("email", 200).toLowerCase(), company = v("company", 120), branches = v("branches", 20), message = v("message", 2000);
  if (v("website", 10) !== "") redirect("/demo?sent=1");   // honeypot: look successful to bots
  if (name.length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) bad("Enter your name and a valid email address."); if (company.length < 2) bad("Enter your company name.");
  const staff = await asService(async (db) => {
    const n = (await db.one<{ mine: string; all: string }>("select count(*) filter (where email = $1) mine, count(*) all from demo_requests where created_at > now() - interval '1 hour'", [email]))!;
    if (Number(n.mine) >= 2 || Number(n.all) >= 60) return null;
    await db.q("insert into demo_requests(name, email, company, branches, message) values ($1,$2,$3,$4,$5)", [name, email, company, branches, message]);
    return db.q<{ email: string }>("select p.email from platform_staff s join profiles p on p.id = s.user_id where s.role in ('support','super_admin')");
  });
  if (!staff) return bad("We've already received your request. We'll be in touch.");
  for (const s of staff) await sendMail(s.email, (tr) => [tr("Demonstration requested by {0}", company), link("/platform/demos")]);
  redirect("/demo?sent=1");
}
