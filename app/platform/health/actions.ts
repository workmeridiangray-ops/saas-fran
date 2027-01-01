"use server";
import { asService } from "@/lib/db";
import { run, fail, str } from "@/lib/flash";
import { platformAudit, requireStaff } from "@/lib/platform";
import { sendAgain } from "@/lib/mail";

export async function resendMail(f: FormData) {
  const staff = await requireStaff(["technical", "support"]); const id = str(f, "id");
  return run("/platform/health", "/platform/health", "Sent.", async () => {
    if (!/^\d{1,18}$/.test(id)) fail("A required choice is missing.");
    await asService((db) => platformAudit(db, staff.user.id, null, "outbox", "resend", id), staff.user.id); if (!(await sendAgain(id))) fail("The mail server still refuses it. The reason is shown below.");
  });
}
