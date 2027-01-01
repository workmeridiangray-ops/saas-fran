"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTransition } from "react";
import { Star } from "lucide-react";
import { useT } from "@/components/i18n/LocaleProvider";
import { setFavourite } from "./favourite-actions";

interface Item { href: string; label: string }
export function FavouriteStar({ items }: { items: Item[] }) {
  const t = useT(), path = usePathname(), [busy, start] = useTransition(), on = items.some((i) => i.href === path); if (path === "/") return null;
  return <button type="button" disabled={busy} aria-pressed={on} title={on ? t("Remove from favourites") : t("Add to favourites")} aria-label={on ? t("Remove from favourites") : t("Add to favourites")} className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-md hover:bg-sunken"
    onClick={() => { const label = document.querySelector("main h1")?.textContent ?? document.title; start(() => setFavourite(path, label, !on)); }}><Star aria-hidden size={18} className={on ? "fill-current text-brand" : "text-muted"} /></button>;
}
export function FavouriteLinks({ items }: { items: Item[] }) {
  const t = useT(); if (items.length === 0) return null;
  return <nav aria-label={t("Favourites")} className="mb-2"><p className="px-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{t("Favourites")}</p><ul>{items.map((i) => <li key={i.href}><Link href={i.href} className="flex min-h-touch items-center gap-1.5 rounded-md px-1.5 text-sm hover:bg-sunken"><Star aria-hidden size={16} className="shrink-0 text-muted" /><span className="truncate">{i.label}</span></Link></li>)}</ul></nav>;
}
