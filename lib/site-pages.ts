import { asService } from "@/lib/db";

/** Public pages whose words belong to the operator. Nothing shows until they have been written and published in /platform/pages. */
export const SITE_PAGES = { about: "About us", terms: "Terms of service", privacy: "Privacy", cancellation: "Subscription and cancellation", cookies: "Cookies" } as const;
export type SiteKey = keyof typeof SITE_PAGES;
export interface SiteVersion { key: SiteKey; version: number; title: string; body: string; title_es: string | null; body_es: string | null; hidden: boolean; published_at: string }
const LATEST = "select distinct on (key) key, version, title, body, title_es, body_es, hidden, published_at from site_pages order by key, version desc";
export const latestPages = () => asService((db) => db.q<SiteVersion>(LATEST));
/** The ones to link to, in the order above. */
export async function publishedPages(): Promise<{ key: SiteKey; href: string; title: string; title_es: string | null }[]> {
  const rows = await asService((db) => db.q<{ key: SiteKey; title: string; title_es: string | null }>(`select key, title, title_es from (${LATEST}) p where not hidden`));
  return (Object.keys(SITE_PAGES) as SiteKey[]).flatMap((k) => { const r = rows.find((x) => x.key === k); return r ? [{ key: k, href: k === "about" ? "/about" : `/legal/${k}`, title: r.title, title_es: r.title_es }] : []; });
}
export async function pageVersions(key: SiteKey): Promise<SiteVersion[]> {
  return asService((db) => db.q<SiteVersion>("select key, version, title, body, title_es, body_es, hidden, published_at from site_pages where key = $1 order by version desc", [key]));
}
