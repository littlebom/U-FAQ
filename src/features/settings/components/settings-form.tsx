"use client";

import dynamic from "next/dynamic";
import { useId, useState, type FormEvent } from "react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { adminFetch, apiErrorCode } from "@/shared/lib/http/admin-fetch";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import type { SiteSettings } from "../_internal/settings";
import { SETTINGS_API, settingsErrorKey } from "../_internal/settings-view";

/** The editor is heavy and browser-only: it loads after the page, as in the article form. */
const RichTextEditor = dynamic(() => import("@/features/articles/editor").then((m) => m.RichTextEditor), {
  ssr: false,
  loading: () => <div className="min-h-[320px] rounded-[12px] bg-soft" aria-hidden />,
});

/** The whole /admin/settings page below its heading (spec §9): site name, contact email, privacy policy. */
export function SettingsForm({ initial }: { initial: SiteSettings }) {
  const t = useT();
  const locale = useLocale();
  const siteThId = useId();
  const siteEnId = useId();
  const emailId = useId();

  const [siteTh, setSiteTh] = useState(initial.siteName.th);
  const [siteEn, setSiteEn] = useState(initial.siteName.en);
  const [contactEmail, setContactEmail] = useState(initial.contactEmail ?? "");
  const [policyTh, setPolicyTh] = useState(initial.privacyPolicy.th);
  const [policyEn, setPolicyEn] = useState(initial.privacyPolicy.en);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  /** Wraps a field's setter: an edit after a save takes the "saved" note away. */
  const edit =
    (set: (value: string) => void) =>
    (value: string): void => {
      set(value);
      setState((current) => (current === "saved" ? "idle" : current));
    };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState("saving");
    setProblem(null);
    try {
      await adminFetch<SiteSettings>("PUT", SETTINGS_API, {
        siteName: { th: siteTh, en: siteEn },
        contactEmail,
        privacyPolicy: { th: policyTh, en: policyEn },
      });
      setState("saved");
    } catch (error) {
      setProblem(settingsErrorKey(apiErrorCode(error)));
      setState("idle");
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]">
        <h2 className="text-card font-bold">{t("settings.site.title")}</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor={siteThId}>{t("settings.field.siteTh")}</label>
            <input
              id={siteThId}
              className="input"
              lang="th"
              maxLength={100}
              value={siteTh}
              onChange={(event) => edit(setSiteTh)(event.target.value)}
              aria-describedby={`${siteThId}-hint`}
            />
            <span className="hint" id={`${siteThId}-hint`}>
              {t("settings.field.siteHint")}
            </span>
          </div>
          <div className="field">
            <label htmlFor={siteEnId}>{t("settings.field.siteEn")}</label>
            <input
              id={siteEnId}
              className="input"
              lang="en"
              maxLength={100}
              value={siteEn}
              onChange={(event) => edit(setSiteEn)(event.target.value)}
              aria-describedby={`${siteEnId}-hint`}
            />
            <span className="hint" id={`${siteEnId}-hint`}>
              {t("settings.field.siteHint")}
            </span>
          </div>
          <div className="field">
            <label htmlFor={emailId}>{t("settings.field.contactEmail")}</label>
            <input
              id={emailId}
              type="email"
              className="input"
              maxLength={320}
              autoComplete="off"
              value={contactEmail}
              onChange={(event) => edit(setContactEmail)(event.target.value)}
              aria-describedby={`${emailId}-hint`}
            />
            <span className="hint" id={`${emailId}-hint`}>
              {t("settings.field.contactHint")}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]">
        <div>
          <h2 className="text-card font-bold">{t("settings.policy.title")}</h2>
          <p className="text-body text-ink-2">{t("settings.policy.hint")}</p>
          <a
            href={`/${locale}/privacy`}
            target="_blank"
            rel="noopener noreferrer"
            className={`text-body font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}
          >
            {t("settings.policy.view")}
          </a>
        </div>
        <div className="field" lang="th">
          <span className="text-body font-semibold">{t("settings.policy.th")}</span>
          <RichTextEditor
            value={initial.privacyPolicy.th}
            onChange={edit(setPolicyTh)}
            label={t("settings.policy.th")}
            placeholder={t("settings.policy.placeholder")}
          />
        </div>
        <div className="field" lang="en">
          <span className="text-body font-semibold">{t("settings.policy.en")}</span>
          <RichTextEditor
            value={initial.privacyPolicy.en}
            onChange={edit(setPolicyEn)}
            label={t("settings.policy.en")}
            placeholder={t("settings.policy.placeholder")}
          />
        </div>
      </div>

      {problem ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="settings-problem">
          {t(problem)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={state === "saving"} className={BTN_PRIMARY}>
          {state === "saving" ? t("settings.saving") : t("settings.save")}
        </button>
        {state === "saved" ? (
          <span role="status" className="text-body text-ink-2" data-testid="settings-saved">
            {t("settings.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}
