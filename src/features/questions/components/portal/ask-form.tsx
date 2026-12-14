"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Paperclip, X } from "lucide-react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { BODY_MAX, BODY_MIN, MAX_FILE_BYTES, MAX_FILES, NAME_MAX, SUGGEST_DEBOUNCE_MS, SUGGEST_MIN_CHARS, TITLE_MAX, TITLE_MIN } from "../../_internal/constants";

const ASK_API = "/api/v1/public/questions";
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

const ERROR_KEYS: Record<string, string> = {
  VALIDATION_ERROR: "ask.error.fields",
  CATEGORY_INVALID: "ask.error.fields",
  FILE_TYPE: "ask.error.fileType",
  FILE_TOO_LARGE: "ask.error.fileSize",
  TOO_LARGE: "ask.error.fileSize",
  LENGTH_REQUIRED: "ask.error.generic",
  TOO_MANY_FILES: "ask.error.fileCount",
  RATE_LIMITED: "ask.error.limited",
  LIMIT_UNAVAILABLE: "ask.error.unavailable",
  MAIL_UNAVAILABLE: "ask.error.unavailable",
  QUESTIONS_CLOSED: "ask.error.closed",
  LOGIN_REQUIRED: "ask.error.login",
  NETWORK: "ask.error.network",
};

interface Suggestion {
  title: string;
  path: string;
  contentLocale: string;
}

const FIELD = "input w-full";
const LABEL = "flex flex-col gap-1.5 text-body font-semibold text-ink";
const HINT = "text-note font-normal text-ink-muted";

/**
 * The ask form of the Portal (spec 2 §6): subject with articles suggested while typing, details, an optional
 * category, up to three attachments, and a name and an address for a person who is not signed in.
 */
export function AskForm({
  categories,
  account,
}: {
  categories: Array<{ id: string; name: string }>;
  /** the signed-in sender: the name and the address come from the account and cannot be changed here */
  account: { name: string; email: string } | null;
}) {
  const t = useT();
  const locale = useLocale();
  const filesId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const text = title.trim();
    if (Array.from(text).length < SUGGEST_MIN_CHARS) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`${ASK_API}/suggest?q=${encodeURIComponent(text)}&locale=${locale}`, { signal: controller.signal })
        .then((response) => (response.ok ? (response.json() as Promise<{ data?: { items?: Suggestion[] } }>) : null))
        .then((json) => setSuggestions(json?.data?.items ?? []))
        .catch(() => undefined); // suggestions are a help, never an error on the form
    }, SUGGEST_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [title, locale]);

  // A title cut below the minimum hides the last suggestions at once, without a state change inside the effect.
  const shown = Array.from(title.trim()).length >= SUGGEST_MIN_CHARS ? suggestions : [];

  const addFiles = (picked: FileList | null) => {
    if (!picked) return;
    const next = [...files, ...Array.from(picked)];
    if (picker.current) picker.current.value = "";
    if (next.length > MAX_FILES) return setProblem("ask.error.fileCount");
    if (next.some((file) => file.size > MAX_FILE_BYTES)) return setProblem("ask.error.fileSize");
    setProblem(null);
    setFiles(next);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const titleLength = Array.from(title.trim()).length;
    const bodyLength = body.trim().length;
    if (titleLength < TITLE_MIN || titleLength > TITLE_MAX) return setProblem("ask.error.title");
    if (bodyLength < BODY_MIN || bodyLength > BODY_MAX) return setProblem("ask.error.body");
    setState("sending");
    setProblem(null);
    const form = new FormData();
    form.set("title", title);
    form.set("body", body);
    form.set("locale", locale);
    if (categoryId) form.set("categoryId", categoryId);
    if (!account) {
      form.set("name", name);
      form.set("email", email);
    }
    for (const file of files) form.append("files", file);
    try {
      const response = await fetch(ASK_API, { method: "POST", body: form });
      const json = (await response.json().catch(() => null)) as { success?: boolean; data?: { status?: string; ref?: string }; error?: { code?: string } } | null;
      if (!response.ok || !json?.success) {
        setProblem(ERROR_KEYS[json?.error?.code ?? ""] ?? "ask.error.generic");
        setState("idle");
        return;
      }
      if (json.data?.ref) {
        window.location.assign(`/${locale}/questions/${json.data.ref}`);
        return;
      }
      setState("sent");
    } catch {
      setProblem("ask.error.network");
      setState("idle");
    }
  };

  if (state === "sent") {
    return (
      <div role="status" data-testid="ask-sent" className="flex flex-col gap-2 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]">
        <h2 className="text-card font-bold text-ink">{t("ask.sent.title")}</h2>
        <p className="text-body text-ink-2">{t("ask.sent.body", { email: email.trim() })}</p>
        <p className="text-note text-ink-muted">{t("ask.sent.note")}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      data-testid="ask-form"
      className="flex flex-col gap-5 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]"
    >
      <label className={LABEL}>
        {t("ask.field.title")}
        <input className={FIELD} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={TITLE_MAX} required />
        <span className={HINT}>{t("ask.field.title.hint")}</span>
      </label>

      {shown.length > 0 ? (
        <section aria-live="polite" data-testid="ask-suggestions" className="rounded-[12px] bg-soft px-4 py-3">
          <h2 className="text-body font-semibold text-ink">{t("ask.suggest.title")}</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {shown.map((item) => (
              <li key={item.path}>
                <Link href={item.path} target="_blank" rel="noopener" lang={item.contentLocale} className={`text-body font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
                  {item.title}
                </Link>{" "}
                <span className="text-note text-ink-muted">{t("ask.suggest.newTab")}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <label className={LABEL}>
        {t("ask.field.body")}
        <textarea className="textarea min-h-[180px] w-full" value={body} onChange={(event) => setBody(event.target.value)} maxLength={BODY_MAX} required />
        <span className={HINT}>{t("ask.field.body.hint")}</span>
      </label>

      <label className={LABEL}>
        {t("ask.field.category")}
        <select className="select w-full" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
          <option value="">{t("ask.field.category.none")}</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={filesId} className="text-body font-semibold text-ink">
          {t("ask.field.files")}
        </label>
        <input
          ref={picker}
          id={filesId}
          type="file"
          multiple
          accept={ACCEPT}
          onChange={(event) => addFiles(event.target.files)}
          className="text-body text-ink-2 file:mr-3 file:rounded-[10px] file:border file:border-line file:bg-surface file:px-4 file:py-2 file:text-body file:font-semibold file:text-brand-ink"
        />
        <span className={HINT}>{t("ask.field.files.hint")}</span>
        {files.length > 0 ? (
          <ul className="mt-1 flex flex-col gap-1.5" data-testid="ask-files">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="flex items-center gap-2 text-body text-ink-2">
                <Paperclip aria-hidden className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{file.name}</span>
                <button
                  type="button"
                  aria-label={t("ask.files.remove", { name: file.name })}
                  onClick={() => setFiles(files.filter((_, at) => at !== index))}
                  className={`grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-2 hover:bg-soft ${FOCUS_RING}`}
                >
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {account ? (
        <p className="rounded-[12px] bg-soft px-4 py-3 text-body text-ink-2 [overflow-wrap:anywhere]" data-testid="ask-account">
          {t("ask.field.account", { name: account.name, email: account.email })}
        </p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          <label className={LABEL}>
            {t("ask.field.name")}
            <input className={FIELD} value={name} onChange={(event) => setName(event.target.value)} maxLength={NAME_MAX} autoComplete="name" required />
          </label>
          <label className={LABEL}>
            {t("ask.field.email")}
            <input className={FIELD} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
            <span className={HINT}>{t("ask.field.email.hint")}</span>
          </label>
        </div>
      )}

      <p className="text-note text-ink-muted">
        {t("ask.sub")} {t("ask.privacy")}{" "}
        <Link href={`/${locale}/privacy`} target="_blank" rel="noopener" className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
          {t("ask.privacy.link")}
        </Link>
      </p>

      {problem ? (
        <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="ask-problem">
          {t(problem)}
        </p>
      ) : null}
      <div>
        <button type="submit" disabled={state === "sending"} className={BTN_PRIMARY}>
          {state === "sending" ? t("ask.submitting") : t("ask.submit")}
        </button>
      </div>
    </form>
  );
}
