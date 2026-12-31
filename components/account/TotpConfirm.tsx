"use client";
import { useActionState } from "react";
import { confirmTotp, type TotpState } from "@/app/account/actions";
import { SubmitButton } from "@/components/ui/forms";
import { useT } from "@/components/i18n/LocaleProvider";
import { Field } from "@/components/ui/fields";

export function TotpConfirm() {
  const t = useT(), [state, action] = useActionState<TotpState, FormData>(confirmTotp, {});
  if (state.codes) return (
    <div role="status" className="space-y-1.5">
      <p className="text-sm font-semibold text-ok">{t("Two-factor authentication is on.")}</p>
      <p className="text-sm">{t("Save these recovery codes now. Each works once if you lose your phone.")} <strong>{t("They won't be shown again.")}</strong></p>
      <ul className="grid grid-cols-2 gap-1 rounded-md bg-sunken p-2 font-mono text-sm" aria-label={t("Recovery codes")}>{state.codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <a className="text-sm font-medium text-brand" href="/account">{t("I've saved them")}</a>
    </div>
  );
  return (
    <form action={action} className="space-y-1.5">
      {state.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      <Field label={t("Code from your app")} name="code" inputMode="numeric" autoComplete="one-time-code" required />
      <SubmitButton pending={t("Checking…")}>{t("Turn on two-factor")}</SubmitButton>
    </form>
  );
}
