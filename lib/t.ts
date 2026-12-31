import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ES } from "@/lib/i18n-es";
import { ES_MESSAGES } from "@/lib/i18n-es-messages";
import { currentLocale, isLocale, setRequestLocale, type Locale } from "@/lib/locale";
import { lookup, matcher } from "@/lib/translate";

export async function getLocale(): Promise<Locale> { try { const v = (await cookies()).get("nm_lang")?.value; return isLocale(v) ? v : "en"; } catch { return "en"; } }
/** Every page and layout calls this first, so `tr` knows the reader's language. */
export async function loadLocale(): Promise<Locale> { const l = await getLocale(); setRequestLocale(l); return l; }
const EN: Record<string, string> = {}; const spanish = matcher(ES, ES_MESSAGES);
/** Text on a server-rendered screen. The English is the key; {0}, {1} are filled from the arguments. Pass only the app's own words, not people's data. */
export function tr(text: string, ...args: unknown[]): string; export function tr(text: string | null | undefined, ...args: unknown[]): string | undefined;
export function tr(text: string | null | undefined, ...args: unknown[]) { return text === null || text === undefined ? undefined : lookup(currentLocale() === "es" ? ES : EN, text, args); }
/** The same in a given language, for emails. */
export const trIn = (locale: Locale, text: string, ...args: unknown[]) => lookup(locale === "es" ? ES : EN, text, args);
/** A finished message: an action's result, a refusal from the database, a notification. */
export const trMessage = (text: string, locale: Locale = currentLocale()) => (locale === "es" ? spanish(text) : text);
export const pageTitle = (title: string) => async (): Promise<Metadata> => ({ title: lookup((await getLocale()) === "es" ? ES : EN, title) });
