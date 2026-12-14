"use client";

import { useId, useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BTN_PRIMARY, BTN_SECONDARY, FOCUS_RING } from "@/shared/components/ui";
import { useT } from "@/shared/lib/i18n/client";
import { CLOSE_REASONS, NOTE_MAX, type CloseReason } from "../../_internal/desk.validation";
import type { DeskQuestion } from "../../_internal/desk.types";
import { adminFetch, API, ApiCallError, approveBody, convertHref, deskErrorKey, initialAnswer, loadLatest, saved, seenFor, seeServer, typed } from "./desk-api";

/** TipTap is large: the editor is its own chunk, loaded in the browser only when an answer can be written. */
const RichTextEditor = dynamic(() => import("@/features/articles/editor").then((m) => m.RichTextEditor), {
  ssr: false,
  loading: () => <div className="min-h-[320px] rounded-[12px] bg-soft" aria-hidden />,
});

const CARD = "flex flex-col gap-4 rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]";
const INPUT = `w-full rounded-[12px] border border-line bg-surface px-3 py-2 text-body text-ink ${FOCUS_RING}`;
const EMAIL_TONE: Record<DeskQuestion["answerEmailStatus"], string> = { NONE: "st off", PENDING: "st info", SENT: "st ok", FAILED: "st bad" };

type Assignee = { id: string; name: string; role: string; open: number };

/**
 * The action panels of /admin/questions/[id] (spec 2 §7–§9). Which panels show comes from `question.can`, worked out
 * on the server by transition(): nothing here decides what the viewer may do. After every action the server page is
 * refreshed and the panels redraw from the fresh `question`. This component stays mounted for the whole visit, so the
 * messages and the typed answer survive a refresh (a 403, 404 or 409 keeps what was typed). The editor takes a server
 * answer only when the page brings a new one and nothing was typed (`seeServer` in desk-api.ts); a save never remounts
 * it. After this person's own submit, approve, return or assign, the server's answer replaces the typed one once the
 * refreshed question has arrived. Approve and return send `seen`: the `updatedAt` the typed answer is built on (or the
 * page's, when nothing was typed), so an answer edited from an older one is refused, and a newer answer is never
 * overwritten or sent unread. When the server's answer changes under typing, the editor is `behind`: sending waits
 * until the person loads the latest answer.
 */
export function QuestionDesk({
  question,
  assignees,
  me,
  answeredAtText,
}: {
  question: DeskQuestion;
  assignees: Assignee[];
  me: { id: string };
  /** `question.answeredAt` formatted by the server page, so server and browser render the same text */
  answeredAtText: string | null;
}) {
  const t = useT();
  const router = useRouter();
  const ids = useId();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [refreshing, startRefresh] = useTransition();
  // What the editor shows, the server answer last seen, whether the person typed since, and the editor's mount number.
  const [editor, setEditor] = useState(() => initialAnswer(question.answerHtml ?? "", question.updatedAt));
  const { answer, dirty } = editor;
  // Counts the edits typed, so that an action finishing after more typing does not mark that typing as saved.
  const edits = useRef(0);
  // After an action whose result should replace the typed answer: the `updatedAt` of the question it acted on. The
  // server's answer is taken once a newer question has arrived (never from the old one, should the refresh fail).
  const [resyncFrom, setResyncFrom] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [assigneeByHand, setAssigneeByHand] = useState<string | null>(null);
  const [returnNote, setReturnNote] = useState("");
  const [noteRefused, setNoteRefused] = useState(false);
  const [reason, setReason] = useState<CloseReason>("OTHER");
  const [closeNote, setCloseNote] = useState("");
  const [notifyByHand, setNotifyByHand] = useState<boolean | null>(null);

  const can = question.can;
  const base = `${API}/${question.id}`;
  const unverified = question.status === "PENDING_VERIFY";
  // The default follows the reason (no email for spam) until the person sets the box by hand.
  const notify = unverified ? false : (notifyByHand ?? reason !== "SPAM");
  // The select follows the server's assignee until the person picks someone by hand.
  const assigneeId = assigneeByHand ?? question.assignedTo?.id ?? "";
  // Buttons stay disabled until the refreshed question has landed, not only until the call returns.
  const busy = sending || refreshing;
  // Sending the answer (or returning it) waits while a newer server answer has not been looked at.
  const blocked = busy || editor.behind;

  // Adjusting state to the fresh props during render (not in an effect): take the server's answer when it is new and
  // nothing was typed, or once the question refreshed after this person's own action has arrived.
  const force = resyncFrom !== null && question.updatedAt !== resyncFrom;
  if (force) setResyncFrom(null);
  const seen = seeServer(editor, question.answerHtml ?? "", question.updatedAt, force);
  if (seen !== editor) setEditor(seen);

  const type = (html: string) => {
    edits.current += 1;
    setEditor((state) => typed(state, html));
  };

  const refresh = () => startRefresh(() => router.refresh());

  /**
   * One desk call. `replaceAnswer`: on success the server's answer replaces the typed one (never on an error).
   * `savesAnswer`: on success the typed answer counts as saved (not dirty), unless more was typed meanwhile.
   */
  const act = async (
    run: () => Promise<unknown>,
    doneKey: string,
    { replaceAnswer = false, savesAnswer = false, after }: { replaceAnswer?: boolean; savesAnswer?: boolean; after?: () => void } = {},
  ) => {
    const editsBefore = edits.current;
    const version = question.updatedAt;
    setSending(true);
    setProblem(null);
    setDone(null);
    try {
      await run();
      setDone(doneKey);
      after?.();
      // The server holds what the editor shows: no longer dirty, and no remount (the refresh brings it back sanitized).
      if (savesAnswer && edits.current === editsBefore) setEditor(saved);
      if (replaceAnswer) setResyncFrom(version);
      refresh();
    } catch (error) {
      setProblem(deskErrorKey(error));
      // Show what changed meanwhile (taken, moved on, no longer this person's); the typed answer stays.
      if (error instanceof ApiCallError && [403, 404, 409].includes(error.status)) refresh();
    } finally {
      setSending(false);
    }
  };

  const submit = () => {
    const review = question.submitGoesTo === "review";
    if (!window.confirm(t(review ? "desk.answer.submitReviewConfirm" : "desk.answer.submitConfirm"))) return;
    void act(() => adminFetch("POST", `${base}/submit`, { answerHtml: answer }), review ? "desk.answer.sentReview" : "desk.answer.sent", {
      replaceAnswer: true,
      savesAnswer: true,
    });
  };
  const approve = () => {
    if (!window.confirm(t("desk.review.approveConfirm"))) return;
    // An untouched answer is not sent back: the server sends the stored one, so a stale copy can never overwrite it.
    const body = { seen: seenFor(editor, question.updatedAt), ...approveBody(answer, dirty) };
    void act(() => adminFetch("POST", `${base}/approve`, body), "desk.review.approved", { replaceAnswer: true, savesAnswer: true });
  };
  const sendBack = () => {
    const note = returnNote.trim();
    if (!note) {
      setDone(null);
      setProblem(null);
      setNoteRefused(true);
      noteRef.current?.focus();
      return;
    }
    void act(() => adminFetch("POST", `${base}/return`, { seen: seenFor(editor, question.updatedAt), note }), "desk.review.returned", {
      replaceAnswer: true,
      after: () => setReturnNote(""),
    });
  };
  const close = () => {
    if (!window.confirm(t("desk.close.confirm"))) return;
    const note = closeNote.trim();
    void act(() => adminFetch("POST", `${base}/close`, { reason, note: note || undefined, notify }), "desk.close.done");
  };

  const editing = can.saveDraft || can.submit || can.approve;
  const showAnswer = !(question.status === "PENDING_VERIFY" || question.status === "OPEN") || question.answerHtml !== null;
  const showEmail = question.status === "ANSWERED" || (question.status === "CLOSED" && question.answerEmailStatus !== "NONE");

  return (
    <div className="flex flex-col gap-5" data-testid="question-desk">
      {showAnswer ? (
        <section className={CARD} aria-labelledby={`${ids}-answer`}>
          <h2 id={`${ids}-answer`} className="text-card font-bold">
            {can.approve ? t("desk.review.title") : t("desk.answer.title")}
          </h2>
          {editing ? (
            <>
              {question.reviewNote && can.submit ? (
                <div className="rounded-[12px] border border-line bg-soft px-4 py-3" data-testid="desk-review-note">
                  <h3 className="text-body font-semibold">{t("desk.answer.returned")}</h3>
                  <p className="mt-1 whitespace-pre-wrap text-body [overflow-wrap:anywhere]">{question.reviewNote}</p>
                </div>
              ) : null}
              {editor.behind ? (
                <div className="flex flex-col items-start gap-2 rounded-[12px] border border-line bg-soft px-4 py-3" data-testid="desk-answer-behind">
                  <p className="text-body">{t("desk.answer.behind")}</p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setEditor((state) => loadLatest(state, question.answerHtml ?? "", question.updatedAt))}
                    className={BTN_SECONDARY}
                    data-testid="desk-load-latest"
                  >
                    {t("desk.answer.loadLatest")}
                  </button>
                </div>
              ) : null}
              <div lang={question.locale}>
                <RichTextEditor key={editor.revision} value={answer} onChange={type} label={t("desk.answer.editor")} placeholder={t("editor.placeholder")} />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {can.submit ? (
                  <button type="button" disabled={blocked} onClick={submit} className={BTN_PRIMARY} data-testid="desk-submit">
                    {question.submitGoesTo === "review" ? t("desk.answer.submitReview") : t("desk.answer.submit")}
                  </button>
                ) : null}
                {can.approve ? (
                  <button type="button" disabled={blocked} onClick={approve} className={BTN_PRIMARY} data-testid="desk-approve">
                    {t("desk.review.approve")}
                  </button>
                ) : null}
                {can.saveDraft ? (
                  <button
                    type="button"
                    disabled={blocked}
                    onClick={() => void act(() => adminFetch("PUT", `${base}/draft`, { answerHtml: answer }), "desk.answer.saved", { savesAnswer: true })}
                    className={BTN_SECONDARY}
                    data-testid="desk-save-draft"
                  >
                    {t("desk.answer.saveDraft")}
                  </button>
                ) : null}
              </div>
              {question.writerGone ? (
                <p className="text-body text-ink-2" data-testid="desk-writer-gone">
                  {t("desk.review.writerGone")}
                </p>
              ) : null}
              {can.return ? (
                <div className="flex flex-col gap-2">
                  <label htmlFor={`${ids}-return`} className="text-body font-semibold">
                    {t("desk.review.note")}
                  </label>
                  <textarea
                    id={`${ids}-return`}
                    ref={noteRef}
                    rows={3}
                    maxLength={NOTE_MAX}
                    value={returnNote}
                    onChange={(event) => {
                      setReturnNote(event.target.value);
                      setNoteRefused(false);
                    }}
                    aria-invalid={noteRefused || undefined}
                    aria-describedby={noteRefused ? `${ids}-return-error` : undefined}
                    className={INPUT}
                  />
                  {noteRefused ? (
                    <p id={`${ids}-return-error`} className="text-body font-semibold text-[var(--tone-red-ink)]" data-testid="desk-return-error">
                      {t("desk.review.noteRequired")}
                    </p>
                  ) : null}
                  <button type="button" disabled={blocked} onClick={sendBack} className={`${BTN_SECONDARY} self-start`} data-testid="desk-return">
                    {t("desk.review.return")}
                  </button>
                </div>
              ) : null}
            </>
          ) : question.answerHtml ? (
            <>
              {question.status === "IN_REVIEW" && question.assignedTo?.id === me.id ? (
                <p className="text-body text-ink-2" data-testid="desk-answer-waiting">
                  {t("desk.answer.waiting")}
                </p>
              ) : answeredAtText ? (
                <p className="text-note text-ink-muted">
                  {question.answeredBy
                    ? t("desk.answer.by", { name: question.answeredBy.name, date: answeredAtText })
                    : t("desk.answer.byUnknown", { date: answeredAtText })}
                </p>
              ) : null}
              {/* Sanitized by getDeskQuestion on the way out (spec 2 §11): the only HTML this page renders. */}
              <div lang={question.locale} className="article-content" data-testid="desk-answer-body" dangerouslySetInnerHTML={{ __html: question.answerHtml }} />
            </>
          ) : (
            <p className="text-body text-ink-2">{t("desk.answer.none")}</p>
          )}
        </section>
      ) : null}

      {can.assign ? (
        <section className={CARD} aria-labelledby={`${ids}-assign`}>
          <h2 id={`${ids}-assign`} className="text-card font-bold">
            {t("desk.assign.title")}
          </h2>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${ids}-assignee`} className="text-body font-semibold">
              {t("desk.assign.label")}
            </label>
            <select id={`${ids}-assignee`} value={assigneeId} onChange={(event) => setAssigneeByHand(event.target.value)} className={INPUT} data-testid="desk-assignee">
              <option value="" disabled>
                {t("desk.assign.choose")}
              </option>
              {assignees.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.id === me.id
                    ? t("desk.assign.me", { name: person.name, open: person.open })
                    : t("desk.assign.option", { name: person.name, role: t(`account.role.${person.role}`), open: person.open })}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={busy || !assigneeId || assigneeId === question.assignedTo?.id}
            onClick={() =>
              void act(() => adminFetch("POST", `${base}/assign`, { assigneeId }), "desk.assign.done", {
                replaceAnswer: true,
                after: () => setAssigneeByHand(null),
              })
            }
            className={`${BTN_PRIMARY} self-start`}
            data-testid="desk-assign"
          >
            {question.assignedTo ? t("desk.assign.change") : t("desk.assign.submit")}
          </button>
        </section>
      ) : null}

      {question.status === "CLOSED" ? (
        <section className={CARD} aria-labelledby={`${ids}-closed`} data-testid="desk-closed">
          <h2 id={`${ids}-closed`} className="text-card font-bold">
            {question.closedReason
              ? t("desk.close.closedAs", { reason: t(`desk.close.reason.${question.closedReason}`) })
              : t("desk.status.CLOSED")}
          </h2>
          {question.closedNote ? (
            <div>
              <h3 className="text-body font-semibold">{t("desk.close.noteSent")}</h3>
              <p lang={question.locale} className="mt-1 whitespace-pre-wrap text-body [overflow-wrap:anywhere]">
                {question.closedNote}
              </p>
              {question.answerEmailStatus === "NONE" ? (
                <p className="mt-1 text-note text-ink-muted" data-testid="desk-closed-note-hidden">
                  {t("desk.close.noteHidden")}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {showEmail ? (
        <section className={CARD} aria-labelledby={`${ids}-email`} data-testid="desk-email">
          <h2 id={`${ids}-email`} className="text-card font-bold">
            {t("desk.email.title")}
          </h2>
          <p>
            <span className={EMAIL_TONE[question.answerEmailStatus]} data-testid="desk-email-status">
              {t(`desk.email.${question.answerEmailStatus}`)}
            </span>
          </p>
          {question.answerEmailStatus === "PENDING" && can.resend ? (
            <p className="text-body text-ink-2" data-testid="desk-email-stale">
              {t("desk.email.stale")}
            </p>
          ) : null}
          {can.resend ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(() => adminFetch("POST", `${base}/resend-email`), "desk.email.resent")}
              className={`${BTN_SECONDARY} self-start`}
              data-testid="desk-resend"
            >
              {t("desk.email.resend")}
            </button>
          ) : null}
        </section>
      ) : null}

      {question.status === "ANSWERED" && (question.article || can.convert) ? (
        <section className={CARD} aria-labelledby={`${ids}-convert`} data-testid="desk-convert-panel">
          <h2 id={`${ids}-convert`} className="text-card font-bold">
            {t("desk.convert.title")}
          </h2>
          {question.article ? (
            <>
              <p className="text-body text-ink-2" data-testid="desk-converted">
                {t("desk.convert.done")}
              </p>
              <Link
                href={`/admin/articles/${question.article.id}`}
                className={`self-start text-body font-semibold text-brand-ink underline ${FOCUS_RING}`}
                data-testid="desk-convert-view"
              >
                {t("desk.convert.view")}
              </Link>
            </>
          ) : (
            <>
              <p className="text-body text-ink-2">{t("desk.convert.body")}</p>
              <Link href={convertHref(question.id)} className={`${BTN_SECONDARY} self-start`} data-testid="desk-convert">
                {t("desk.convert.open")}
              </Link>
            </>
          )}
        </section>
      ) : null}

      {can.close ? (
        <section className={CARD} aria-labelledby={`${ids}-close`}>
          {/* Folded, so that closing is never the obvious next click. */}
          <details>
            <summary id={`${ids}-close`} className={`cursor-pointer text-card font-bold ${FOCUS_RING}`}>
              {t("desk.close.title")}
            </summary>
            <div className="mt-4 flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label htmlFor={`${ids}-reason`} className="text-body font-semibold">
                  {t("desk.close.reason")}
                </label>
                <select id={`${ids}-reason`} value={reason} onChange={(event) => setReason(event.target.value as CloseReason)} className={INPUT} data-testid="desk-close-reason">
                  {CLOSE_REASONS.map((code) => (
                    <option key={code} value={code}>
                      {t(`desk.close.reason.${code}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor={`${ids}-close-note`} className="text-body font-semibold">
                  {t("desk.close.note")}
                </label>
                <textarea
                  id={`${ids}-close-note`}
                  rows={3}
                  maxLength={NOTE_MAX}
                  value={closeNote}
                  onChange={(event) => setCloseNote(event.target.value)}
                  aria-describedby={notify ? undefined : `${ids}-close-note-hint`}
                  className={INPUT}
                />
                {notify ? null : (
                  <p id={`${ids}-close-note-hint`} className="text-note text-ink-muted" data-testid="desk-close-note-hidden">
                    {t("desk.close.noteHidden")}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1">
                <label className="flex items-center gap-2 text-body">
                  <input
                    type="checkbox"
                    checked={notify}
                    disabled={unverified}
                    onChange={(event) => setNotifyByHand(event.target.checked)}
                    className="size-4 accent-[var(--brand-deep)]"
                    data-testid="desk-close-notify"
                  />
                  {t("desk.close.notify")}
                </label>
                {unverified ? <p className="text-note text-ink-muted">{t("desk.close.notifyUnverified")}</p> : null}
              </div>
              <button type="button" disabled={busy} onClick={close} className={`btn-sm btn-danger self-start ${FOCUS_RING}`} data-testid="desk-close">
                {t("desk.close.submit")}
              </button>
            </div>
          </details>
        </section>
      ) : null}

      {/* Live regions stay rendered and in the accessibility tree while empty (never display:none), so that a screen
          reader hears the text put into them; empty, they take no room (the column's gap is cancelled). */}
      <p role="alert" className="text-body font-semibold text-[var(--tone-red-ink)] empty:-mt-5" data-testid="desk-problem">
        {problem ? t(problem) : null}
      </p>
      <p role="status" className="text-body font-semibold text-ink-2 empty:-mt-5" data-testid="desk-done">
        {done ? t(done) : null}
      </p>
    </div>
  );
}
