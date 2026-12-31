import { loadLocale } from "@/lib/t";
import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import { Suspense } from "react";
import { Remember } from "@/components/ui/Remember";
import { LocaleProvider } from "@/components/i18n/LocaleProvider";

export const metadata: Metadata = {
  title: { default: "Network Manager", template: "%s · Network Manager" },
  description: "Multi-company management for franchises, branches and outlets.",
};

/**
 * Start React only once the whole page has arrived. The React build bundled with Next 15 can suspend on a part of the page
 * that is still streaming and then resume at the wrong element, which showed up as a hydration error on about 1 load in 14
 * under load. Next runs `__next_s` (its "before interactive" queue) before hydrating, so the wait goes there.
 * Checked by tests/e2e/20-hydration.mjs; remove it if that passes without it after a Next upgrade.
 */
const WAIT_FOR_PAGE = `(function(q){q.reduce=function(){return new Promise(function(r){document.readyState==="loading"?document.addEventListener("DOMContentLoaded",function(){r()}):r()})};self.__next_s=q})([0])`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await loadLocale();
  
  return (
    <html lang={locale}>
      <head><script dangerouslySetInnerHTML={{ __html: WAIT_FOR_PAGE }} /></head>
      <body className="min-h-screen font-sans text-base antialiased"><LocaleProvider locale={locale}>{children}<Suspense fallback={null}><Remember /></Suspense></LocaleProvider></body>
    </html>
  );
}
