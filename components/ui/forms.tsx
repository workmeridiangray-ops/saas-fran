"use client";
import { useFormStatus } from "react-dom";
import { useT } from "@/components/i18n/LocaleProvider";

export function SubmitButton({ children, pending, variant = "primary", className = "", ...rest }: Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, "formAction" | "aria-label"> & {
  children: React.ReactNode; pending?: string; variant?: "primary" | "secondary" | "danger"; className?: string;
}) {
  const { pending: busy } = useFormStatus(), t = useT();
  const v = { primary: "bg-brand text-white hover:brightness-90", secondary: "border border-line-strong bg-surface hover:bg-sunken", danger: "border border-danger bg-surface text-danger hover:bg-danger-bg" }[variant];
  return (
    <button {...rest} type="submit" disabled={busy} aria-disabled={busy}
      className={`inline-flex min-h-touch items-center justify-center rounded-md px-3 text-sm font-medium transition-colors disabled:cursor-wait disabled:opacity-60 ${v} ${className}`}>
      {busy ? pending ?? t("Saving…") : children}
    </button>
  );
}
