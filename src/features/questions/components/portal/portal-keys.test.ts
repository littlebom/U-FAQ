import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UI_MESSAGES } from "@/shared/lib/i18n/messages";

const ROOT = join(import.meta.dirname, "../../../../..");

/** The Portal files of the question system that show text: every literal key they use must be a message. */
const FILES = [
  "src/features/questions/components/portal/ask-entry.tsx",
  "src/features/questions/components/portal/ask-form.tsx",
  "src/features/questions/components/portal/verify-button.tsx",
  "src/app/[locale]/ask/page.tsx",
  "src/app/[locale]/questions/[ref]/page.tsx",
  "src/features/questions/components/portal/asker-question-view.tsx",
  "src/features/questions/components/portal/my-questions-list.tsx",
  "src/app/[locale]/account/questions/page.tsx",
  "src/app/[locale]/account/questions/[id]/page.tsx",
  "src/features/auth/components/account-panel.tsx",
];

/** `t("key")`, `translate(locale, "key")`, `setProblem("key")` and the quoted values of a key map ("ask.error.x"). */
const KEY = /\b(?:t|translate\([^,]+,|setProblem)\s*\(?\s*"([a-z][\w.]+)"|:\s*"((?:ask|qtrack)\.[\w.]+)"/g;

describe("the Portal pages of the question system", () => {
  it("use only message keys that exist", () => {
    const missing = FILES.flatMap((file) => {
      const text = readFileSync(join(ROOT, file), "utf8");
      return [...text.matchAll(KEY)].map((match) => match[1] ?? match[2]).filter((key) => !(key in UI_MESSAGES)).map((key) => `${file}: ${key}`);
    });
    expect(missing).toEqual([]);
  });

  it("see the keys given to setProblem", () => {
    const keys = [...'setProblem("ask.error.name", "name")'.matchAll(KEY)].map((match) => match[1] ?? match[2]);
    expect(keys).toEqual(["ask.error.name"]);
  });

  it("have every My questions key the new pages use, in Thai and English", () => {
    const used = new Set(
      FILES.flatMap((file) => [...readFileSync(join(ROOT, file), "utf8").matchAll(/"((?:myq|account\.questions)\.[\w.]+)"/g)].map((match) => match[1])),
    );
    for (const key of ["myq.title", "myq.empty", "myq.back", "myq.pager.at", "account.questions.title", "account.questions.body", "account.questions.open"]) {
      expect(used).toContain(key);
    }
    for (const key of used) {
      const message = (UI_MESSAGES as Record<string, { th?: string; en?: string }>)[key];
      expect(message?.th, key).toBeTruthy();
      expect(message?.en, key).toBeTruthy();
    }
  });

  it("have a message for every status an asker can see", () => {
    for (const status of ["PENDING_VERIFY", "RECEIVED", "ANSWERED", "CLOSED"]) expect(UI_MESSAGES).toHaveProperty([`qtrack.status.${status}`]);
  });
});
