import { loadLocale, pageTitle, tr } from "@/lib/t";
import Link from "next/link";
import { asUser } from "@/lib/db";
import { requireCtx } from "@/lib/ctx";
import { guard } from "@/lib/guard";
import { saveList } from "../actions";
import { TextArea } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel } from "@/components/ui";

export const generateMetadata = pageTitle("Joining and leaving checklists");

export default async function StaffLists({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale();
  const ctx = await requireCtx(); const denied = guard(ctx, "people", { action: "edit", module: "people", what: tr("staff records") }); if (denied) return denied;
  const { ok, err } = await searchParams;
  const lists = await asUser(ctx.user.id, (db) => db.q<{ id: string; kind: string; items: { text: string }[] }>("select id, kind, items from staff_lists where company_id = $1 order by kind", [ctx.companyId]));
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href="/staff" className="text-brand underline">{tr("Staff records")}</Link> / {tr("Checklists")}</nav>
      <PageHeader title={tr("Joining and leaving checklists")} description={tr("What has to happen when someone starts or leaves. Each person gets their own copy.")} /><Flash ok={ok} err={err} />
      <div className="grid gap-3 lg:grid-cols-2">{lists.map((l) => <Panel key={l.id} title={l.kind === "joining" ? tr("When someone joins") : tr("When someone leaves")}><form action={saveList} className="space-y-1.5"><input type="hidden" name="id" value={l.id} /><TextArea label={l.kind === "joining" ? tr("Joining steps, one per line") : tr("Leaving steps, one per line")} name="steps" rows={10} defaultValue={l.items.map((i) => i.text).join("\n")} /><SubmitButton pending={tr("Saving…")}>{tr("Save checklist")}</SubmitButton></form></Panel>)}</div>
    </>
  );
}
