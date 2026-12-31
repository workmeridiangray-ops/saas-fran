import { OfflineInspections } from "@/components/offline/OfflineInspections";
export const metadata = { title: "Offline inspections" };
/** Holds no company data itself: it is saved on the device so it can open without a connection. */
export default function Offline() { return <main id="main" className="mx-auto max-w-prose space-y-3 p-3"><OfflineInspections /></main>; }
