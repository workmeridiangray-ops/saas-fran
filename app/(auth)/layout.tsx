import { loadLocale, tr } from "@/lib/t";
import { ForgetRecent } from "@/components/shell/Recent";
import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  await loadLocale();
  return (
    <main className="mx-auto flex min-h-screen max-w-form flex-col justify-center p-3">
      <p className="mb-3 text-sm font-semibold text-brand">{tr("Network Manager")}</p>
      {children}<ForgetRecent />
      <div className="mt-3"><LanguageSwitch next="/signin" /></div>
    </main>
  );
}
