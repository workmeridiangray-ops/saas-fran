import { loadLocale, pageTitle, tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { Status, type Tone } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import { IMPACT, IMPACT_TONE, loadNotices, type Notice } from "@/lib/notices";

export const generateMetadata = pageTitle("Service status");

/** Live check of the database plus what staff have written. If the database is down the page still answers, and says so. */
export default async function ServiceStatus() {
  await loadLocale();
  let up = true, notices: Notice[] = [];
  try { notices = await asService((db) => loadNotices(db, 90)); } catch { up = false; }
  const now = Date.now(), open = notices.filter((n) => !n.resolved_at && new Date(n.starts_at).getTime() <= now), planned = notices.filter((n) => !n.resolved_at && new Date(n.starts_at).getTime() > now), past = notices.filter((n) => n.resolved_at);
  const [tone, text]: [Tone, string] = !up || open.some((n) => n.impact === "down") ? ["danger", tr("Something is down")] : open.length ? ["warn", tr("Some things need attention")] : ["ok", tr("Everything is working")];
  const List = ({ title, items }: { title: string; items: Notice[] }) => <section className="mt-4 border-t border-line pt-3"><h2 className="text-xl font-semibold">{title}</h2>{items.map((n) => <article key={n.id} className="mt-2"><div className="flex flex-wrap items-center gap-1"><h3 className="text-base font-semibold">{n.title}</h3><Status tone={n.resolved_at ? "neutral" : IMPACT_TONE[n.impact]}>{n.resolved_at ? tr("Resolved") : tr(IMPACT[n.impact])}</Status></div>
    <p className="text-sm text-muted">{fmtDateTime(n.starts_at)}{n.resolved_at && ` – ${fmtDateTime(n.resolved_at)}`} UTC</p><ol className="mt-0.5 space-y-0.5">{n.updates.map((u, i) => <li key={i} className="text-sm"><span className="text-muted">{fmtDateTime(u.created_at)}</span> {u.body}</li>)}</ol></article>)}</section>;
  return (
    <div className="max-w-prose"><h1 className="text-2xl font-semibold">{tr("Service status")}</h1><div className="mt-2 rounded-lg border border-line bg-surface p-3"><Status tone={tone}>{text}</Status><p className="mt-1 text-sm text-muted">{up ? tr("The app and its database answered just now.") : tr("The app is running but can't reach its database.")}</p></div>
      {open.length > 0 && <List title={tr("Now")} items={open} />}{planned.length > 0 && <List title={tr("Planned")} items={planned} />}
      {past.length > 0 ? <List title={tr("Last 90 days")} items={past} /> : up && <p className="mt-3 text-sm text-muted">{tr("No problems recorded in the last 90 days.")}</p>}
    </div>
  );
}
