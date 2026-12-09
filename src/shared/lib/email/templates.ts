import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

/** One member per template. A plan that adds an email adds a member here and a `case` in renderEmail. */
export type EmailSpec = { template: "test"; vars: { siteName: string } };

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

/** `subject` and every paragraph are plain text: they are escaped here, once. */
function compose(locale: Locale, subject: string, paragraphs: string[]): RenderedEmail {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`).join("");
  const html =
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>` +
    `<body style="font-family:Sarabun,Arial,sans-serif;font-size:16px;line-height:1.6;color:#1f2937">` +
    `<div style="max-width:560px;margin:0 auto;padding:24px">${body}</div></body></html>`;
  return { subject, html, text: paragraphs.join("\n\n") };
}

export function renderEmail(spec: EmailSpec, locale: Locale): RenderedEmail {
  const t = makeT(locale);
  switch (spec.template) {
    case "test":
      return compose(locale, t("email.test.subject", spec.vars), [t("email.test.body", spec.vars)]);
  }
}
