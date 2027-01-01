"use client";
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n/LocaleProvider";

const boxes = () => [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"][form="bulk"][name="id"]')];
/** Opens a page that shows what was chosen and asks what to change. Nothing happens until it's confirmed there. */
export function BulkBar({ action, back }: { action: string; back: string }) {
  const t = useT(), [n, setN] = useState(0);
  useEffect(() => { const count = () => setN(boxes().filter((b) => b.checked).length); count(); document.addEventListener("change", count); return () => document.removeEventListener("change", count); }, []);
  return <form id="bulk" role="search" aria-label={t("Change several at once")} action={action} className="mb-1.5 flex min-h-touch flex-wrap items-center gap-2"><input type="hidden" name="back" value={back} />
    <span role="status" className="text-sm text-muted">{n === 0 ? t("Tick rows to change several at once.") : n === 1 ? t("1 chosen") : t("{0} chosen", n)}</span>{n > 0 && <button className="inline-flex min-h-touch items-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium hover:bg-sunken">{t("Change them…")}</button>}</form>;
}
export function PickAll() {
  const t = useT();
  return <th scope="col" className="w-1 border-b border-line bg-sunken px-2 py-1"><label className="inline-flex min-h-touch min-w-touch items-center justify-center"><input type="checkbox" onChange={(e) => { const on = e.currentTarget.checked; boxes().forEach((b) => { b.checked = on; }); document.dispatchEvent(new Event("change")); }} /><span className="sr-only">{t("Choose every row on this page")}</span></label></th>;
}
