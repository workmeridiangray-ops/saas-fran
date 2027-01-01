import { getLocale, loadLocale, pageTitle, tr } from "@/lib/t";
import { asService } from "@/lib/db";
import { StateMessage } from "@/components/ui";
import { fmtDate } from "@/lib/format";

export const generateMetadata = pageTitle("Product updates");

export default async function Updates() {
  await loadLocale(); const es = (await getLocale()) === "es";
  const rows = await asService((db) => db.q<{ id: string; title: string; body: string; title_es: string | null; body_es: string | null; published_at: string }>("select id, title, body, title_es, body_es, published_at from product_updates where published_at <= now() order by published_at desc limit 50"));
  return (
    <div className="max-w-prose"><h1 className="text-2xl font-semibold">{tr("Product updates")}</h1><p className="mt-1 text-base text-muted">{tr("What's new in Network Manager.")}</p>
      {rows.length === 0 ? <div className="mt-3"><StateMessage title={tr("No updates yet")}>{tr("New features and changes will be listed here.")}</StateMessage></div> : rows.map((r) => <article key={r.id} className="mt-3 border-t border-line pt-3"><p className="text-sm text-muted">{fmtDate(r.published_at)}</p><h2 className="text-xl font-semibold">{(es && r.title_es) || r.title}</h2><p className="mt-0.5 whitespace-pre-line text-base">{(es && r.body_es) || r.body}</p></article>)}
    </div>
  );
}
