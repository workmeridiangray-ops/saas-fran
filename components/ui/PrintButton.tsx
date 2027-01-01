"use client";
import { useT } from "@/components/i18n/LocaleProvider";

export function PrintButton() {
  const t = useT();
  return <button type="button" onClick={() => window.print()} className="inline-flex min-h-touch items-center rounded-md bg-brand px-3 text-sm font-medium text-white">{t("Print or save as PDF")}</button>;
}
