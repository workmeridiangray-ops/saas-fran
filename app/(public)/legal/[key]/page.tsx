import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadLocale, tr } from "@/lib/t";
import { SITE_PAGES, type SiteKey } from "@/lib/site-pages";
import { SitePage } from "../../SitePage";

const known = (k: string): k is SiteKey => Object.hasOwn(SITE_PAGES, k) && k !== "about";
export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> { await loadLocale(); const { key } = await params; return known(key) ? { title: tr(SITE_PAGES[key]) } : {}; }
export default async function Legal({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ version?: string }> }) {
  const { key } = await params; if (!known(key)) notFound(); return <SitePage k={key} wanted={(await searchParams).version} />;
}
