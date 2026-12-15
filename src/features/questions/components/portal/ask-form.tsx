"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Paperclip, X } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, FOCUS_RING } from "@/shared/components/ui";
import { ASK_TITLE_EVENT, takeAskTitle } from "@/shared/lib/ask-handoff";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import {
  BODY_MAX,
  BODY_MIN,
  MAX_FILE_BYTES,
  MAX_FILES,
  NAME_MAX,
  SUGGEST_DEBOUNCE_MS,
  SUGGEST_MIN_CHARS,
  TITLE_MAX,
  TITLE_MIN,
  UNVERIFIED_DAYS,
} from "../../_internal/constants";

const ASK_API = "/api/v1/public/questions";
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

/** The field a problem belongs to: it is marked invalid and gets the focus. */
type Field = "title" | "body" | "name" | "email" | "files";

/** A plain shape check before sending; the server checks the address again. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ERROR_FIELDS: Record<string, Field> = {
  FILE_TYPE: "files",
  FILE_TOO_LARGE: "files",
  TOO_LARGE: "files",
  TOO_MANY_FILES: "files",
};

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
const GROUP = "flex flex-col gap-1.5";
const LABEL = "text-body font-semibold text-ink";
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
  const base = useId();
  const ids = {
    title: `${base}-title`,
    titleHint: `${base}-title-hint`,
    body: `${base}-body`,
    bodyHint: `${base}-body-hint`,
    category: `${base}-category`,
    files: `${base}-files`,
    filesHint: `${base}-files-hint`,
    name: `${base}-name`,
    email: `${base}-email`,
    emailHint: `${base}-email-hint`,
    problem: `${base}-problem`,
  };
  const picker = useRef<HTMLInputElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const bodyField = useRef<HTMLTextAreaElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const fileButton = useRef<HTMLButtonElement>(null);
  const removeButtons = useRef<Array<HTMLButtonElement | null>>([]);
  /** the index whose remove button takes the focus after a file is removed */
  const focusAfterRemove = useRef<number | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [problem, setProblemState] = useState<{ key: string; field: Field | null } | null>(null);

  /** Show a problem; a problem of one field marks that field and moves the focus to it. */
  const setProblem = (key: string, field: Field | null = null) => {
    setProblemState({ key, field });
    if (field) ({ title: titleField, body: bodyField, name: nameField, email: emailField, files: fileButton })[field].current?.focus();
  };

  // A subject handed over by the chatbot (spec 3 §8): read once, then gone from the tab's storage. It is read after
  // mount, not in the initial state, so the server's HTML and the first client render agree; the one extra render
  // happens only when a subject was handed over. While the form is shown, a hand-over from the panel on this same page
  // (whose link does not mount the form again) is announced by ASK_TITLE_EVENT. A subject already typed is kept.
  useEffect(() => {
    const take = () => {
      const handed = takeAskTitle();
      if (handed) setTitle((now) => (now.trim() === "" ? handed : now));
    };
    take();
    window.addEventListener(ASK_TITLE_EVENT, take);
    return () => window.removeEventListener(ASK_TITLE_EVENT, take);
  }, []);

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

  // After a file is removed: the next remove button, or the file button when no file follows.
  useEffect(() => {
    const at = focusAfterRemove.current;
    if (at === null) return;
    focusAfterRemove.current = null;
    (at < files.length ? removeButtons.current[at] : fileButton.current)?.focus();
  }, [files]);

  // A title cut below the minimum hides the last suggestions at once, without a state change inside the effect.
  const shown = Array.from(title.trim()).length >= SUGGEST_MIN_CHARS ? suggestions : [];

  /** aria-describedby of a field: its hint, and the problem when the problem is this field's. */
  const describedBy = (field: Field, hint?: string) => [hint, problem?.field === field ? ids.problem : null].filter(Boolean).join(" ") || undefined;
  const invalid = (field: Field) => (problem?.field === field ? true : undefined);

  const addFiles = (picked: FileList | null) => {
    if (!picked) return;
    const next = [...files, ...Array.from(picked)];
    if (picker.current) picker.current.value = "";
    if (next.length > MAX_FILES) return setProblem("ask.error.fileCount", "files");
    if (next.some((file) => file.size > MAX_FILE_BYTES)) return setProblem("ask.error.fileSize", "files");
    setProblemState(null);
    setFiles(next);
  };

  const removeFile = (index: number) => {
    focusAfterRemove.current = index;
    setFiles(files.filter((_, at) => at !== index));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const titleLength = Array.from(title.trim()).length;
    const bodyLength = body.trim().length;
    if (titleLength < TITLE_MIN || titleLength > TITLE_MAX) return setProblem("ask.error.title", "title");
    if (bodyLength < BODY_MIN || bodyLength > BODY_MAX) return setProblem("ask.error.body", "body");
    if (!account && name.trim() === "") return setProblem("ask.error.name", "name");
    if (!account && !EMAIL.test(email.trim())) return setProblem("ask.error.email", "email");
    setState("sending");
    setProblemState(null);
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
      const json = (await response.json().catch(() => null)) as { success?: boolean; data?: { status?: string; id?: string }; error?: { code?: string } } | null;
      if (!response.ok || !json?.success) {
        // A reverse proxy that refuses a large body answers 413 with a page of its own, not with our JSON.
        const code = json?.error?.code ?? (response.status === 413 ? "TOO_LARGE" : "");
        setState("idle");
        setProblem(ERROR_KEYS[code] ?? "ask.error.generic", ERROR_FIELDS[code] ?? null);
        return;
      }
      if (json.data?.status === "OPEN" && json.data.id) {
        window.location.assign(`/${locale}/account/questions/${json.data.id}`);
        return;
      }
      setState("sent");
    } catch {
      setState("idle");
      setProblem("ask.error.network");
    }
  };

  if (state === "sent") {
    return (
      <div role="status" data-testid="ask-sent" className="flex flex-col gap-2 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]">
        <h2 className="text-card font-bold text-ink">{t("ask.sent.title")}</h2>
        <p className="text-body text-ink-2">{t("ask.sent.body", { email: email.trim() })}</p>
        <p className="text-note text-ink-muted">{t("ask.sent.note", { days: UNVERIFIED_DAYS })}</p>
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
      <div className={GROUP}>
        <label htmlFor={ids.title} className={LABEL}>
          {t("ask.field.title")}
        </label>
        <input
          ref={titleField}
          id={ids.title}
          className={FIELD}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={TITLE_MAX}
          required
          aria-invalid={invalid("title")}
          aria-describedby={describedBy("title", ids.titleHint)}
        />
        <span id={ids.titleHint} className={HINT}>
          {t("ask.field.title.hint")}
        </span>
      </div>

      {/* Always mounted, so that a screen reader hears the count when suggestions arrive. */}
      <p className="sr-only" aria-live="polite" data-testid="ask-suggest-count">
        {shown.length > 0 ? t("ask.suggest.count", { count: shown.length }) : ""}
      </p>
      {shown.length > 0 ? (
        <section data-testid="ask-suggestions" className="rounded-[12px] bg-soft px-4 py-3">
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

      <div className={GROUP}>
        <label htmlFor={ids.body} className={LABEL}>
          {t("ask.field.body")}
        </label>
        <textarea
          ref={bodyField}
          id={ids.body}
          className="textarea min-h-[180px] w-full"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={BODY_MAX}
          required
          aria-invalid={invalid("body")}
          aria-describedby={describedBy("body", ids.bodyHint)}
        />
        <span id={ids.bodyHint} className={HINT}>
          {t("ask.field.body.hint")}
        </span>
      </div>

      <div className={GROUP}>
        <label htmlFor={ids.category} className={LABEL}>
          {t("ask.field.category")}
        </label>
        <select id={ids.category} className="select w-full" value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
          <option value="">{t("ask.field.category.none")}</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </div>

      <div role="group" aria-labelledby={ids.files} className={GROUP}>
        <span id={ids.files} className={LABEL}>
          {t("ask.field.files")}
        </span>
        <span id={ids.filesHint} className={HINT}>
          {t("ask.field.files.hint")}
        </span>
        {/* The browser's own file control speaks its own language: hidden, and opened by the button below. */}
        <input
          ref={picker}
          type="file"
          multiple
          accept={ACCEPT}
          tabIndex={-1}
          aria-hidden
          onChange={(event) => addFiles(event.target.files)}
          className="sr-only"
          data-testid="ask-file-input"
        />
        {files.length > 0 ? (
          <ul className="flex flex-col gap-1.5" data-testid="ask-files">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-[10px] border border-line px-3 py-1.5 text-body text-ink-2">
                <Paperclip aria-hidden className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{file.name}</span>
                <button
                  ref={(button) => {
                    removeButtons.current[index] = button;
                  }}
                  type="button"
                  aria-label={t("ask.files.remove", { name: file.name })}
                  onClick={() => removeFile(index)}
                  className={`grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-2 hover:bg-soft ${FOCUS_RING}`}
                >
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-1">
          <button
            ref={fileButton}
            type="button"
            onClick={() => picker.current?.click()}
            aria-describedby={describedBy("files", ids.filesHint)}
            className={BTN_SECONDARY}
            data-testid="ask-file-button"
          >
            <Paperclip aria-hidden className="size-4" />
            {t("ask.files.choose")}
          </button>
        </div>
      </div>

      {account ? (
        <p className="rounded-[12px] bg-soft px-4 py-3 text-body text-ink-2 [overflow-wrap:anywhere]" data-testid="ask-account">
          {t("ask.field.account", { name: account.name, email: account.email })}
        </p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          <div className={GROUP}>
            <label htmlFor={ids.name} className={LABEL}>
              {t("ask.field.name")}
            </label>
            <input
              ref={nameField}
              id={ids.name}
              className={FIELD}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={NAME_MAX}
              autoComplete="name"
              required
              aria-invalid={invalid("name")}
              aria-describedby={describedBy("name")}
            />
          </div>
          <div className={GROUP}>
            <label htmlFor={ids.email} className={LABEL}>
              {t("ask.field.email")}
            </label>
            <input
              ref={emailField}
              id={ids.email}
              className={FIELD}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              aria-invalid={invalid("email")}
              aria-describedby={describedBy("email", ids.emailHint)}
            />
            <span id={ids.emailHint} className={HINT}>
              {t("ask.field.email.hint")}
            </span>
          </div>
        </div>
      )}

      <p className="text-note text-ink-muted">
        {t("ask.sub")} {t("ask.privacy")}{" "}
        <Link href={`/${locale}/privacy`} target="_blank" rel="noopener" className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
          {t("ask.privacy.link")}
        </Link>
      </p>

      {problem ? (
        <p id={ids.problem} role="alert" className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="ask-problem">
          {t(problem.key)}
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
