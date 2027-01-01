"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { useT } from "@/components/i18n/LocaleProvider";

/** A panel at the side (at the bottom on a phone). The page behind stays usable; Escape or the cross closes it and focus goes back. */
export function Drawer({ label, close, children }: { label: string; close: string; children: React.ReactNode }) {
  const t = useT(), router = useRouter(), box = useRef<HTMLElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null; box.current?.querySelector<HTMLElement>("h2")?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") router.push(close, { scroll: false }); }; document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); if (from?.isConnected) from.focus(); };
  }, [label, close, router]);
  return <aside ref={box} aria-label={t("Preview: {0}", label)} className="fixed inset-x-0 bottom-0 z-40 max-h-[75vh] overflow-y-auto rounded-t-lg border border-line bg-surface p-3 shadow-overlay sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[24rem] sm:rounded-none">
    <Link href={close} scroll={false} className="absolute right-1 top-1 inline-flex min-h-touch min-w-touch items-center justify-center rounded-md text-muted hover:bg-sunken"><X aria-hidden size={18} /><span className="sr-only">{t("Close preview")}</span></Link>{children}</aside>;
}
