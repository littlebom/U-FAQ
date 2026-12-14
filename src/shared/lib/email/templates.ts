import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

/** One member per template. A plan that adds an email adds a member here and a `case` in renderEmail. */
export type EmailSpec =
  | { template: "test"; vars: { siteName: string } }
  | { template: "magic-link"; vars: { siteName: string; url: string; minutes: number } }
  | { template: "question-verify"; vars: { siteName: string; title: string; url: string; days: number } }
  | { template: "question-received"; vars: { siteName: string; number: number; title: string; url: string } }
  | { template: "question-new"; vars: { siteName: string; number: number; title: string; url: string } }
  | { template: "question-assigned"; vars: { siteName: string; number: number; title: string; url: string; note: string | null } }
  | { template: "question-review"; vars: { siteName: string; number: number; title: string; url: string } }
  | { template: "question-answered"; vars: { siteName: string; number: number; title: string; url: string; answerHtml: string; answerText: string } }
  | { template: "question-closed"; vars: { siteName: string; number: number; title: string; url: string; note: string | null } };

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

interface EmailAction {
  label: string;
  url: string;
}

/** A block of HTML that was sanitized by the caller, with the plain text that stands for it in the text part. */
interface EmailRichBlock {
  html: string;
  text: string;
}

/**
 * `subject`, every paragraph and the action label are plain text, escaped here once. The action URL is escaped as an
 * attribute. `rich.html` is the one input that is not escaped here: the caller passes sanitized HTML only.
 */
function compose(locale: Locale, subject: string, paragraphs: string[], action?: EmailAction, rich?: EmailRichBlock): RenderedEmail {
  const blocks = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`);
  if (rich) blocks.push(`<div style="margin:0 0 16px;padding:12px 16px;border-left:3px solid #BF2C64">${rich.html}</div>`);
  if (action) {
    const button =
      `<p style="margin:0 0 24px"><a href="${escapeHtml(action.url)}" ` +
      `style="display:inline-block;background:#BF2C64;color:#ffffff;padding:12px 24px;border-radius:10px;` +
      `font-weight:700;text-decoration:none">${escapeHtml(action.label)}</a></p>`;
    blocks.splice(1, 0, button);
  }
  const html =
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>` +
    `<body style="font-family:Sarabun,Arial,sans-serif;font-size:16px;line-height:1.6;color:#1f2937">` +
    `<div style="max-width:560px;margin:0 auto;padding:24px">${blocks.join("")}</div></body></html>`;
  const textParts = action ? [paragraphs[0], `${action.label}: ${action.url}`, ...paragraphs.slice(1)] : [...paragraphs];
  if (rich) textParts.push(rich.text);
  return { subject, html, text: textParts.join("\n\n") };
}

export function renderEmail(spec: EmailSpec, locale: Locale): RenderedEmail {
  const t = makeT(locale);
  switch (spec.template) {
    case "test":
      return compose(locale, t("email.test.subject", spec.vars), [t("email.test.body", spec.vars)]);
    case "magic-link": {
      const { siteName, url, minutes } = spec.vars;
      return compose(
        locale,
        t("email.magicLink.subject", { siteName }),
        [t("email.magicLink.intro", { siteName }), t("email.magicLink.expiry", { minutes }), t("email.magicLink.ignore")],
        { label: t("email.magicLink.action"), url },
      );
    }
    case "question-verify": {
      const { siteName, title, url, days } = spec.vars;
      return compose(
        locale,
        t("email.questionVerify.subject", { siteName }),
        [t("email.questionVerify.intro", { title }), t("email.questionVerify.keep"), t("email.questionVerify.expiry", { days }), t("email.questionVerify.ignore")],
        { label: t("email.questionVerify.action"), url },
      );
    }
    case "question-received": {
      const { siteName, number, title, url } = spec.vars;
      return compose(
        locale,
        t("email.questionReceived.subject", { number }),
        [t("email.questionReceived.intro", { siteName, title, number }), t("email.questionReceived.next")],
        { label: t("email.questionReceived.action"), url },
      );
    }
    case "question-new": {
      const { siteName, number, title, url } = spec.vars;
      return compose(
        locale,
        t("email.questionNew.subject", { number }),
        [t("email.questionNew.intro", { siteName, title, number }), t("email.questionNew.note")],
        { label: t("email.questionNew.action"), url },
      );
    }
    case "question-assigned": {
      const { siteName, number, title, url, note } = spec.vars;
      return compose(
        locale,
        t("email.questionAssigned.subject", { number }),
        [t("email.questionAssigned.intro", { siteName, title, number }), ...(note ? [t("email.questionAssigned.note", { note })] : [])],
        { label: t("email.questionAssigned.action"), url },
      );
    }
    case "question-review": {
      const { siteName, number, title, url } = spec.vars;
      return compose(locale, t("email.questionReview.subject", { number }), [t("email.questionReview.intro", { siteName, title, number })], {
        label: t("email.questionReview.action"),
        url,
      });
    }
    case "question-answered": {
      const { siteName, number, title, url, answerHtml, answerText } = spec.vars;
      return compose(
        locale,
        t("email.questionAnswered.subject", { number }),
        [t("email.questionAnswered.intro", { siteName, title }), t("email.questionAnswered.answer")],
        { label: t("email.questionAnswered.action"), url },
        { html: answerHtml, text: answerText },
      );
    }
    case "question-closed": {
      const { siteName, number, title, url, note } = spec.vars;
      return compose(
        locale,
        t("email.questionClosed.subject", { number }),
        [t("email.questionClosed.intro", { siteName, title }), ...(note ? [t("email.questionClosed.note", { note })] : []), t("email.questionClosed.again")],
        { label: t("email.questionClosed.action"), url },
      );
    }
  }
}
