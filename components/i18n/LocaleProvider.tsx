"use client";
import { createContext, useContext, useMemo } from "react";
import { ES_CLIENT } from "@/lib/i18n-es-client";
import type { Locale } from "@/lib/locale";
import { lookup } from "@/lib/translate";

const Ctx = createContext<Locale>("en"); const EN: Record<string, string> = {};
export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) { return <Ctx.Provider value={locale}>{children}</Ctx.Provider>; }
/** Text in components that run in the browser. Server-rendered screens use `tr` from lib/t instead. */
export function useT() { const l = useContext(Ctx); return useMemo(() => (text: string, ...args: unknown[]) => lookup(l === "es" ? ES_CLIENT : EN, text, args), [l]); }
