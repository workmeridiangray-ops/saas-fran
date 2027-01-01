import { asService } from "@/lib/db";
import type { Locale } from "@/lib/locale";

export interface Starter { id: string; kind: "checklist" | "inspection"; industry: string; name: string; items: string; name_es: string | null; items_es: string | null; hidden: boolean }
export const INDUSTRIES: Record<string, string> = { "": "Every industry", restaurants: "Restaurants and food", printing: "Printing", retail: "Retail", education: "Education", services: "Services", general: "Other" };
/** Ready-made forms for a company's line of work, in the reader's language. Choosing one fills in the form; the company's copy is its own. */
export async function startersFor(kind: Starter["kind"], industry: string, locale: Locale) {
  const rows = await asService((db) => db.q<Starter>("select * from starter_forms where kind = $1 and not hidden and industry in ('', $2) order by (industry = ''), name", [kind, industry]));
  return rows.map((r) => ({ id: r.id, name: (locale === "es" && r.name_es) || r.name, items: (locale === "es" && r.items_es) || r.items }));
}
