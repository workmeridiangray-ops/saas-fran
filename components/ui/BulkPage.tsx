import { tr, trMessage } from "@/lib/t";
import Link from "next/link";
import { Alert, PageHeader, Panel } from "@/components/ui";
import { Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";

/** What was ticked, and what to change about all of it. After a partial result it comes back with only the ones that were refused. */
export function BulkPage({ title, rows, back, done, why, action, extra, statuses, people, children }: { title: string; rows: { id: string; title: string; note: string }[]; back: string; done?: string; why?: string; action: (f: FormData) => Promise<void>; extra?: React.ReactNode; statuses: [string, string][]; people: { user_id: string; name: string }[]; children?: React.ReactNode }) {
  const n = Number(done) || 0;
  return (
    <>
      <nav aria-label={tr("Breadcrumb")} className="mb-1 text-sm text-muted"><Link href={back} className="text-brand underline">{tr("Back to the list")}</Link></nav>
      <PageHeader title={title} description={rows.length ? tr("Anything left as it is stays unchanged on every one of them.") : undefined} />
      {why && <div className="mb-3 max-w-prose"><Alert tone="warn" title={tr("{0} changed, {1} not", n, rows.length)}>{why.split("\n").map((w) => <span key={w} className="block">{trMessage(w)}</span>)}{tr("These are the ones that weren't changed.")}</Alert></div>}
      {rows.length === 0 ? <p className="text-sm">{tr("Nothing was chosen. Go back and tick some rows.")}</p> : <div className="grid items-start gap-3 lg:grid-cols-2">
        <Panel title={rows.length === 1 ? tr("1 chosen") : tr("{0} chosen", rows.length)}><ul className="max-h-[24rem] divide-y divide-line overflow-y-auto">{rows.map((r) => <li key={r.id} className="py-1 text-sm"><span className="font-medium">{r.title}</span><span className="block text-xs text-muted">{r.note}</span></li>)}</ul></Panel>
        <Panel title={tr("What to change")}><form action={action} className="space-y-2">{rows.map((r) => <input key={r.id} type="hidden" name="id" value={r.id} />)}<input type="hidden" name="back" value={back} />
          <Select label={tr("Status")} name="status" placeholder={tr("Leave as it is")} options={statuses.map(([value, label]) => ({ value, label }))} />
          <Select label={tr("Assignee")} name="assignee_id" placeholder={tr("Leave as it is")} options={[{ value: "none", label: tr("Nobody") }, ...people.map((p) => ({ value: p.user_id, label: p.name }))]} />
          <Select label={tr("Priority")} name="priority" placeholder={tr("Leave as it is")} options={["low", "normal", "high", "urgent"].map((v) => ({ value: v, label: tr(v[0]!.toUpperCase() + v.slice(1)) }))} />{extra}
          <div className="flex gap-1"><SubmitButton>{rows.length === 1 ? tr("Change 1") : tr("Change all {0}", rows.length)}</SubmitButton><Link href={back} className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-brand">{tr("Cancel")}</Link></div></form></Panel></div>}
      {children}
    </>
  );
}
