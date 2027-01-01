"use server";
import { asUser } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { fail, run, str } from "@/lib/flash";

const WHY: Record<string, string> = { wait: "Too many wrong codes. Wait an hour, or ask for an invitation by email instead.", unknown: "That code isn't right. Check it with the person who gave it to you.", member: "You already belong to that company. Choose it from your workspaces.",
  waiting: "You've already asked. They haven't answered yet.", declined: "That company has turned down your requests. Speak to your manager." };
export async function askToJoin(f: FormData) {
  const u = await requireUser();
  return run("/join", "/join", "Your request was sent. You'll get an email when they answer.", async () => {
    if (str(f, "code").length < 6) fail("Type the code your company gave you.");
    const r = (await asUser(u.id, (db) => db.one<{ r: string }>("select public.ask_to_join($1, $2) r", [str(f, "code"), str(f, "note")])))!.r; if (r !== "sent") fail(WHY[r] ?? "That code isn't right. Check it with the person who gave it to you.");
  });
}
