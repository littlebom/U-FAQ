"use client";

import { useState } from "react";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

const MicrosoftLogo = (
  <svg className="size-[18px]" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#F25022" d="M1 1h10v10H1z" />
    <path fill="#7FBA00" d="M13 1h10v10H13z" />
    <path fill="#00A4EF" d="M1 13h10v10H1z" />
    <path fill="#FFB900" d="M13 13h10v10H13z" />
  </svg>
);

export function MicrosoftButton({
  callbackPath,
  onError,
  onStart,
}: {
  callbackPath: string;
  onError: (code: string) => void;
  onStart: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);

  const start = async () => {
    onStart();
    setBusy(true);
    try {
      const { error } = await authClient.signIn.social({
        provider: "microsoft",
        callbackURL: callbackPath,
        errorCallbackURL: `/${locale}/login`,
      });
      if (error) onError(error.code ?? "generic");
    } catch {
      onError("generic");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={busy}
      className="flex h-11 items-center justify-center gap-2.5 rounded-[12px] border border-field-line bg-surface px-5 text-body font-bold text-ink hover:bg-soft disabled:opacity-60"
    >
      {MicrosoftLogo}
      {t("auth.microsoft")}
    </button>
  );
}
