import { loadLocale, pageTitle } from "@/lib/t";
import { OfflineInspections } from "@/components/offline/OfflineInspections";
export const generateMetadata = pageTitle("Offline inspections");
/** Holds no company data itself: it is saved on the device so it can open without a connection. */
export default async function Offline() {
  await loadLocale();
 return <main id="main" className="mx-auto max-w-prose space-y-3 p-3"><OfflineInspections /></main>; }
