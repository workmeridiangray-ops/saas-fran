import { tr } from "@/lib/t";
import Link from "next/link";
import { setTaskStatus } from "./actions";
import { SubmitButton } from "@/components/ui/forms";
import { Status } from "@/components/ui";
import { fmtDateTime, titleCase } from "@/lib/format";

interface Row { id: string; title: string; status: string; priority: string; due_at: string | null; branch: string | null; tz: string | null; assignee: string | null }
const NEXT: Record<string, [string, string][]> = { open: [["in_progress", "Start"]], in_progress: [["done", "Mark done"], ["blocked", "Mark blocked"]], blocked: [["in_progress", "Resume"]], done: [["open", "Reopen"]] };

/** The same tasks as the list, in one column per status. Cards move with buttons, so it works by keyboard and on a phone. */
export function Board({ rows, zone, canMove }: { rows: Row[]; zone: string; canMove: boolean }) {
  return (
    <div className="grid items-start gap-2 sm:grid-cols-2 xl:grid-cols-4">{["open", "in_progress", "blocked", "done"].map((s) => { const cards = rows.filter((r) => r.status === s); return (
      <section key={s} aria-label={tr(titleCase(s))} className="rounded-lg bg-sunken p-1.5"><h2 className="mb-1 flex justify-between text-sm font-semibold"><span>{tr(titleCase(s))}</span><span className="font-normal text-muted">{cards.length}</span></h2>
        {cards.length === 0 ? <p className="py-1 text-sm text-muted">{tr("None")}</p> : <ul className="space-y-1">{cards.slice(0, 50).map((t) => { const late = t.due_at && new Date(t.due_at) < new Date() && s !== "done"; return (
          <li key={t.id} className="rounded-md border border-line bg-surface p-1.5"><Link href={`/tasks/${t.id}`} className="block break-words text-sm font-medium text-brand">{t.title}</Link>
            <p className="mt-0.5 text-xs text-muted">{t.branch ?? tr("Company")} · {t.assignee ?? tr("Unassigned")}</p>
            {(t.due_at || t.priority === "high" || t.priority === "urgent") && <p className="mt-0.5 flex flex-wrap items-center gap-0.5 text-xs text-muted">{t.due_at && fmtDateTime(t.due_at, t.tz ?? zone)}{late && <Status tone="danger">{tr("Overdue")}</Status>}{["high", "urgent"].includes(t.priority) && <Status tone="warn">{tr(titleCase(t.priority))}</Status>}</p>}
            {canMove && <div className="mt-1 flex flex-wrap gap-0.5">{NEXT[s]!.map(([to, label]) => <form key={to} action={setTaskStatus}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="to" value={to} /><input type="hidden" name="back" value="board" /><SubmitButton variant="secondary" pending="…">{tr(label)}<span className="sr-only"> {t.title}</span></SubmitButton></form>)}</div>}</li>); })}</ul>}
        {cards.length > 50 && <p className="mt-1 text-xs text-muted">{tr("Showing the first 50. Filter to see the rest.")}</p>}
      </section>); })}</div>
  );
}
