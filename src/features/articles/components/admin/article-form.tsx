"use client";

import { useCallback, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import {
  formProblem,
  toFormState,
  toPayload,
  withStatus,
  type ArticleFormState,
  type LocaleForm,
} from "../../_internal/form-state";
import { articlePath } from "../../_internal/paths";
import type { AdminArticle, ArticleStatus, ArticleType } from "../../_internal/types";
import { adminFetch, errorKey } from "./api";
import { DraftButton } from "./draft-button";
import { SelectField, TextAreaField, TextField } from "./fields";

/**
 * TipTap is large and only this form needs it: the editor is its own chunk, loaded in the browser when the form shows,
 * so /admin/categories and /admin/articles (which import the feature's barrel) do not ship it.
 */
const RichTextEditor = dynamic(() => import("./rich-text-editor").then((m) => m.RichTextEditor), {
  ssr: false,
  loading: () => <div className="min-h-[320px] rounded-[12px] bg-soft" aria-hidden />,
});

const API = "/api/v1/admin/articles";

/**
 * A new article filled from elsewhere (an answered question, a question the chatbot could not answer): what the form
 * starts with, where its first save goes instead of POST /api/v1/admin/articles, and the message key of the notice shown
 * above the fields until it is saved. That first save is always a draft.
 */
export interface ArticleFormSeed {
  title: string;
  content: string;
  categoryId: string | null;
  createPath: string;
  noticeKey: string;
}

/**
 * The form of /admin/articles/new (article: null) and /admin/articles/[id]. Both languages are always mounted, so
 * switching the tab never loses what was typed; the hidden one is taken out with `hidden`.
 */
export function ArticleForm({
  article,
  categories,
  seed,
}: {
  article: AdminArticle | null;
  categories: Array<{ id: string; name: string }>;
  seed?: ArticleFormSeed;
}) {
  const t = useT();
  const router = useRouter();
  const [saved, setSaved] = useState(article);
  const [state, setState] = useState<ArticleFormState>(() => toFormState(article, seed));
  const [tab, setTab] = useState<Locale>("th");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Unsaved changes: the AI draft is made from the saved Thai text, so the button waits for a save.
  const [dirty, setDirty] = useState(false);
  // A translation draft is being made: saving and the English fields are locked until it ends.
  const [drafting, setDrafting] = useState(false);
  // The editor reads `value` only when it mounts; a new number mounts the English editor again with the draft.
  const [enRevision, setEnRevision] = useState(0);

  const change = (next: (current: ArticleFormState) => ArticleFormState) => {
    setDone(false);
    setDirty(true);
    setState(next);
  };
  const setLocale = (locale: Locale, patch: Partial<LocaleForm>) =>
    change((current) => ({ ...current, [locale]: { ...current[locale], ...patch } }));

  /** A finished AI draft: the server's English replaces the tab's fields. Thai fields keep what is typed in them. */
  const applyDraft = useCallback((fresh: AdminArticle) => {
    setSaved(fresh);
    setState((current) => ({ ...current, en: toFormState(fresh).en }));
    setEnRevision((revision) => revision + 1);
    setDone(false);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = formProblem(state);
    if (found) {
      setProblem(found);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const body = toPayload(state, saved?.en != null);
      if (!saved) {
        const created = await adminFetch<AdminArticle>("POST", seed?.createPath ?? API, body);
        router.replace(`/admin/articles/${created.id}`);
        return;
      }
      setSaved(await adminFetch<AdminArticle>("PATCH", `${API}/${saved.id}`, body));
      setDirty(false);
      setDone(true);
    } catch (error) {
      setProblem(errorKey(error));
    }
    setBusy(false);
  };

  const remove = async () => {
    if (!saved || !window.confirm(t("art.deleteConfirm"))) return;
    setBusy(true);
    setProblem(null);
    try {
      await adminFetch("DELETE", `${API}/${saved.id}`);
      router.replace("/admin/articles");
      router.refresh();
    } catch (error) {
      setProblem(errorKey(error));
      setBusy(false);
    }
  };

  // Spec §6 step 5: an AI draft is published only after a staff save, so "published" waits for that save.
  const aiDraft = saved?.en?.aiDrafted === true;
  // A form filled from what a person wrote (a question, a chatbot question) is saved as a draft first: its create route
  // forces DRAFT, so the form does not offer to publish before that save.
  const seededDraft = seed !== undefined && saved === null;
  const statusOptions = (locale: Locale) => [
    { value: "DRAFT", label: t("art.status.DRAFT") },
    {
      value: "PUBLISHED",
      label: t("art.status.PUBLISHED"),
      disabled: seededDraft || (locale === "en" && (state.th.status !== "PUBLISHED" || aiDraft)),
    },
  ];

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href="/admin/articles" className={`inline-flex items-center gap-1.5 self-start text-body font-semibold text-ink-2 hover:text-ink ${FOCUS_RING}`}>
          <ArrowLeft className="size-4" aria-hidden />
          {t("art.back")}
        </Link>
        <h1 className="text-title font-bold">{saved ? t("art.editTitle") : t("art.newTitle")}</h1>
      </div>

      {seed && !saved ? (
        <p role="note" className="rounded-[12px] border border-line bg-soft px-4 py-3 text-body text-ink" data-testid="article-seed-notice">
          {t(seed.noticeKey)}
        </p>
      ) : null}

      <div className="form-grid rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]">
        <SelectField
          label={t("art.field.type")}
          value={state.type}
          onChange={(type) => change((current) => ({ ...current, type: type as ArticleType }))}
          options={[
            { value: "FAQ", label: t("art.type.FAQ") },
            { value: "GUIDE", label: t("art.type.GUIDE") },
          ]}
        />
        <SelectField
          label={t("art.field.category")}
          value={state.categoryId}
          onChange={(categoryId) => change((current) => ({ ...current, categoryId }))}
          options={[{ value: "", label: t("art.noCategory") }, ...categories.map((category) => ({ value: category.id, label: category.name }))]}
        />
        <TextField
          label={t("art.field.sortOrder")}
          hint={t("art.field.sortOrderHint")}
          value={String(state.sortOrder)}
          onChange={(text) => change((current) => ({ ...current, sortOrder: Math.min(Number(text.replace(/\D/g, "")) || 0, 100_000) }))}
          maxLength={6}
        />
      </div>

      <div className="rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]">
        <div className="tabs" role="tablist" aria-label={t("art.languages")}>
          {LOCALES.map((locale) => (
            <button
              key={locale}
              type="button"
              role="tab"
              id={`tab-${locale}`}
              aria-selected={tab === locale}
              aria-controls={`panel-${locale}`}
              className={`tab ${tab === locale ? "on" : ""} ${FOCUS_RING}`}
              onClick={() => setTab(locale)}
            >
              {t(`art.tab.${locale}`)}
            </button>
          ))}
        </div>

        {LOCALES.map((locale) => {
          const translation = saved?.[locale] ?? null;
          const locked = locale === "en" && drafting;
          return (
            <div
              key={locale}
              role="tabpanel"
              id={`panel-${locale}`}
              aria-labelledby={`tab-${locale}`}
              data-testid={`panel-${locale}`}
              hidden={tab !== locale}
              className="flex flex-col gap-4"
            >
              {locale === "en" ? <p className="text-body text-ink-2">{t("art.enHint")}</p> : null}
              {locale === "en" ? <DraftButton article={saved} dirty={dirty} onRunning={setDrafting} onDrafted={applyDraft} /> : null}
              {/* While a draft is made, the English fields take no input: the draft will replace them. */}
              <div className={`flex flex-col gap-4 ${locked ? "opacity-60" : ""}`} inert={locked} aria-busy={locked}>
                <TextField
                  label={t("art.field.title")}
                  value={state[locale].title}
                  onChange={(title) => setLocale(locale, { title })}
                  maxLength={500}
                  lang={locale}
                />
                <TextAreaField
                  label={t("art.field.excerpt")}
                  hint={t("art.field.excerptHint")}
                  value={state[locale].excerpt}
                  onChange={(excerpt) => setLocale(locale, { excerpt })}
                  maxLength={500}
                  lang={locale}
                />
                <div className="field" lang={locale}>
                  <span className="text-body font-semibold">{t("art.field.content")}</span>
                  <RichTextEditor
                    key={locale === "en" ? `en-${enRevision}` : "th"}
                    value={state[locale].content}
                    onChange={(content) => setLocale(locale, { content })}
                    label={`${t("art.field.content")} (${t(`art.tab.${locale}`)})`}
                    placeholder={t("editor.placeholder")}
                  />
                </div>
                <SelectField
                  label={t("art.field.status")}
                  value={state[locale].status}
                  onChange={(status) => change((current) => withStatus(current, locale, status as ArticleStatus))}
                  options={statusOptions(locale)}
                />
                {locale === "en" && aiDraft ? (
                  <p className="text-body font-semibold text-ink-2" data-testid="ai-draft-note">
                    {t("art.draft.needsReview")}
                  </p>
                ) : null}
              </div>
              {translation ? (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-ink-2">
                  <span>{t("art.slug")}:</span>
                  <code data-testid={`slug-${locale}`}>{translation.slug}</code>
                  {translation.status === "PUBLISHED" ? (
                    <a
                      href={articlePath(locale, translation.slug)}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`public-link-${locale}`}
                      className={`inline-flex items-center gap-1 font-semibold text-brand-ink underline ${FOCUS_RING}`}
                    >
                      {t("art.viewPublic")}
                      <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  ) : null}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {problem ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="article-problem">
          {t(problem)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || drafting} className={BTN_PRIMARY}>
          {t("art.save")}
        </button>
        {done ? (
          <span role="status" className="text-body font-semibold text-ink-2" data-testid="article-saved">
            {t("content.saved")}
          </span>
        ) : null}
        {saved ? (
          <button type="button" disabled={busy || drafting} onClick={() => void remove()} className={`btn-sm btn-danger ml-auto ${FOCUS_RING}`}>
            {t("art.delete")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
