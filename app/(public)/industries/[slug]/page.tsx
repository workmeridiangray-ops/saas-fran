import { notFound } from "next/navigation";
import { loadLocale } from "@/lib/t";
import { industries } from "@/lib/site";
import { SiteDetail } from "../../SiteDetail";

type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) { await loadLocale(); const { slug } = await params, p = industries().find((x) => x.slug === slug); return p ? { title: p.title, description: p.intro } : {}; }
export default async function Industry({ params }: Props) { await loadLocale(); const { slug } = await params, p = industries().find((x) => x.slug === slug); if (!p) notFound(); return <SiteDetail page={p} />; }
