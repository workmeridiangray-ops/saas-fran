import { cache } from "react";

export const LOCALES = { en: "English", es: "Español" } as const;
export type Locale = keyof typeof LOCALES;
export const isLocale = (v: unknown): v is Locale => typeof v === "string" && v in LOCALES;

// One small object per request on the server (React's per-request cache). In the browser the page's own lang says it.
const request = cache((): { locale: Locale } => ({ locale: "en" }));
export const setRequestLocale = (l: Locale) => { request().locale = l; };
export function currentLocale(): Locale { if (typeof document !== "undefined") { const l = document.documentElement.lang; return isLocale(l) ? l : "en"; } return request().locale; }
