"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import { useT } from "@/shared/lib/i18n/client";
import { ACCOUNT_BUTTON } from "./account-classes";

const FIELD =
  "h-11 w-full rounded-[10px] border border-transparent bg-soft px-3.5 text-field text-ink outline-none focus:border-brand focus:bg-surface";

/** true when the server saved the change; false on a refusal or a network failure (never throws) */
async function patchAccount(body: { name?: string; locale?: Locale }): Promise<boolean> {
  try {
    const res = await fetch("/api/v1/account", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Spec §9, the "Personal details" card of the account page: the name and the language. */
export function AccountDetails({ user }: { user: { name: string; locale: Locale } }) {
  const t = useT();
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [nameState, setNameState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [languageState, setLanguageState] = useState<"idle" | "saving" | "failed">("idle");

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    setNameState("saving");
    const saved = await patchAccount({ name });
    setNameState(saved ? "saved" : "failed");
    // The identity card is server-rendered: refetch it. Client state (this form, the "saved" status) is kept.
    if (saved) router.refresh();
  };

  const changeLanguage = async (next: Locale) => {
    if (next === user.locale) return;
    setLanguageState("saving");
    if (await patchAccount({ locale: next })) window.location.assign(`/${next}/account`);
    else setLanguageState("failed");
  };

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <form onSubmit={(event) => void saveName(event)} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1.5 text-body font-semibold">
          {t("account.name")}
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} className={FIELD} />
        </label>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={nameState === "saving"} className={`${ACCOUNT_BUTTON} bg-brand-deep text-on-brand`}>
            {t("account.save")}
          </button>
          <span role="status" className="text-note text-ink-muted">
            {nameState === "saved" ? t("account.saved") : nameState === "failed" ? t("account.saveFailed") : ""}
          </span>
        </div>
      </form>

      <div className="flex flex-col gap-1.5">
        <label className="flex flex-col gap-1.5 text-body font-semibold">
          {t("account.language")}
          <select
            value={user.locale}
            disabled={languageState === "saving"}
            onChange={(e) => void changeLanguage(e.target.value as Locale)}
            className={FIELD}
          >
            {LOCALES.map((option) => (
              <option key={option} value={option}>
                {t(`lang.${option}`)}
              </option>
            ))}
          </select>
        </label>
        <span role="status" className="text-note text-ink-muted">
          {languageState === "failed" ? t("account.languageFailed") : ""}
        </span>
      </div>
    </div>
  );
}
