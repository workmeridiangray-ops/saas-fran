import { tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { giveUpAccess, openWorkspace } from "./actions";
import { Panel } from "@/components/ui";
import { SubmitButton } from "@/components/ui/forms";
import { fmtDateTime } from "@/lib/format";

/** Whether this member of staff may look at a customer's workspace right now. Only the customer can change the answer. */
export async function Access({ companyId, staffId, children }: { companyId: string; staffId: string; children?: React.ReactNode }) {
  const d = await asService(async (db) => ({ grant: await db.one<{ id: string; expires_at: string }>("select id, expires_at from support_access_grants where company_id = $1 and staff_user_id = $2 and ended_at is null and expires_at > now() order by expires_at desc limit 1", [companyId, staffId]),
    asked: await db.one("select 1 from support_access_requests where company_id = $1 and staff_user_id = $2 and status = 'pending'", [companyId, staffId]) }));
  return <Panel title={tr("Look at their workspace")}>{d.grant ? <div className="space-y-1"><p className="text-sm">{tr("Allowed until {0}, read only. They can see when you open it.", fmtDateTime(d.grant.expires_at))}</p><form action={openWorkspace} className="flex flex-wrap gap-1"><input type="hidden" name="company_id" value={companyId} /><input type="hidden" name="id" value={d.grant.id} /><SubmitButton>{tr("Open workspace")}</SubmitButton><SubmitButton variant="secondary" formAction={giveUpAccess}>{tr("I'm done, end access")}</SubmitButton></form></div>
    : d.asked ? <p className="text-sm">{tr("You've asked. They haven't answered yet.")}</p> : children ?? <p className="text-sm text-muted">{tr("Not allowed. Ask from one of their help requests.")}</p>}</Panel>;
}
