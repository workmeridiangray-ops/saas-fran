import { ES } from "@/lib/i18n-es";
import { getLocale } from "@/lib/t";
import type { Locale } from "@/lib/locale";
export { LOCALES, isLocale, type Locale } from "@/lib/locale";
export { getLocale };
/** Translate an English string. Anything without a translation stays in English, never blank. */
export function tr(locale: Locale, text: string): string { return locale === "es" ? ES[text] ?? text : text; }
export async function getT(): Promise<{ locale: Locale; t: (text: string) => string }> { const locale = await getLocale(); return { locale, t: (s) => tr(locale, s) }; }
