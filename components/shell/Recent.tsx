"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { useT } from "@/components/i18n/LocaleProvider";

interface Item { href: string; label: string }
const PREFIX = "nm-recent:", MOST = 6, read = (key: string): Item[] => { try { const v = JSON.parse(localStorage.getItem(key) ?? "[]") as Item[]; return Array.isArray(v) ? v.filter((i) => typeof i?.href === "string" && /^\/[^/\\]/.test(i.href) && typeof i.label === "string").slice(0, MOST) : []; } catch { return []; } };

/** The records you opened last, kept only in this browser and forgotten at sign-out. `remember` on one copy only: the menu is on the page twice. */
export function RecentLinks({ who, remember = false }: { who: string; remember?: boolean }) {
  const t = useT(), path = usePathname(), key = PREFIX + who, [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    const show = () => setItems(read(key)); show(); addEventListener("nm-recent", show);
    // A moment later, so the new page's heading is there. A "no access" or "not found" notice has a role and isn't remembered.
    const timer = remember && /\/[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(path) ? setTimeout(() => {
      const h = document.querySelector("main h1"); if (!h?.textContent || h.closest("[role]")) return;
      try { localStorage.setItem(key, JSON.stringify([{ href: path, label: h.textContent.trim().slice(0, 80) }, ...read(key).filter((i) => i.href !== path)].slice(0, MOST))); } catch { return; }
      dispatchEvent(new Event("nm-recent"));
    }, 400) : undefined;
    return () => { removeEventListener("nm-recent", show); clearTimeout(timer); };
  }, [key, path, remember]);
  const list = items.filter((i) => i.href !== path).slice(0, 5); if (list.length === 0) return null;
  return <nav aria-label={t("Recent")} className="mb-2"><p className="px-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{t("Recent")}</p><ul>{list.map((i) => <li key={i.href}><Link href={i.href} className="flex min-h-touch items-center gap-1.5 rounded-md px-1.5 text-sm hover:bg-sunken"><History aria-hidden size={16} className="shrink-0 text-muted" /><span className="truncate">{i.label}</span></Link></li>)}</ul></nav>;
}
/** On the sign-in pages: the next person at this computer doesn't see what the last one opened. */
export function ForgetRecent() {
  useEffect(() => { try { for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k); } catch { /* nothing was kept */ } }, []);
  return null;
}
