import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { saveDemo } from "./actions";
import { Field, Select } from "@/components/ui/fields";
import { SubmitButton } from "@/components/ui/forms";
import { Flash } from "@/components/ui/flash";
import { PageHeader, Panel, StateMessage, Status } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export const generateMetadata = pageTitle("Demo requests");
const NAME: Record<string, string> = { new: "New", contacted: "Contacted", done: "Done" };

export default async function Demos({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await loadLocale(); const { ok, err } = await searchParams;
  const rows = await asService((db) => db.q<{ id: string; name: string; email: string; company: string; branches: string; message: string; status: string; note: string; created_at: string }>("select * from demo_requests order by array_position(array['new','contacted','done'], status), created_at desc limit 200"));
  return (
    <>
      <PageHeader title={tr("Demo requests")} description={tr("From the public “Book a demonstration” page.")} /><Flash ok={ok} err={err} />
      {rows.length === 0 ? <StateMessage title={tr("No requests yet")}>{tr("They appear here and are emailed to support staff.")}</StateMessage> : <div className="grid gap-3 lg:grid-cols-2">{rows.map((r) => <Panel key={r.id} title={r.company}><div className="flex items-start justify-between gap-2"><p className="text-sm">{r.name} · <a className="text-brand underline" href={`mailto:${r.email}`}>{r.email}</a><span className="block text-muted">{tr("{0} branches", r.branches || "—")} · {fmtDateTime(r.created_at)}</span></p><Status tone={r.status === "new" ? "warn" : r.status === "done" ? "ok" : "info"}>{tr(NAME[r.status]!)}</Status></div>{r.message && <p className="mt-1 whitespace-pre-line break-words text-sm">{r.message}</p>}
        <form action={saveDemo} className="mt-1 grid items-end gap-1 sm:grid-cols-[1fr_2fr_auto]"><input type="hidden" name="id" value={r.id} /><Select label={tr("Status")} name="status" defaultValue={r.status} options={Object.entries(NAME).map(([value, l]) => ({ value, label: tr(l) }))} /><Field label={tr("Note")} name="note" defaultValue={r.note} /><SubmitButton variant="secondary">{tr("Save")}</SubmitButton></form></Panel>)}</div>}
    </>
  );
}
