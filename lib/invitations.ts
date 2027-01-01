import type { Ctx } from "@/lib/ctx";
import { issueToken } from "@/lib/auth/tokens";
import { link, sendMail } from "@/lib/mail";

export async function sendInvitation(ctx: Ctx, id: string, email: string) {
  const token = await issueToken("invitation", null, "7 days", { invitation_id: id, company_id: ctx.companyId });
  await sendMail(email, (tr) => [tr("You're invited to {0}", ctx.company.name), tr("{0} invited you to join {1}.\n\nAccept the invitation: {2}\n\nThis link works for 7 days.", ctx.user.displayName || ctx.user.email, ctx.company.name, link(`/invite/${token}`))]);
}
