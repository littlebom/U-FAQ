import "server-only";
import { cache } from "react";
// The small public module of articles: the one HTML allow-list, without the Portal components server.ts carries.
// This file is reachable from the worker (the sign-in email shows the site name).
import { sanitizeHtml } from "@/features/articles/draft";
import type { Prisma } from "@/generated/prisma";
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { AppError } from "@/shared/lib/utils/errors";
import { stripHtml } from "@/shared/lib/utils/text";
import { policyFor, SETTING_KEYS, type SettingKey, type SiteSettings } from "./settings";
import { fromRows, type SettingsInput } from "./validation";

/** The saved settings. Throws when the database cannot be read: the settings form must never show defaults instead. */
export async function readSettings(): Promise<SiteSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { in: [...SETTING_KEYS] } }, select: { key: true, value: true } });
  return fromRows(rows);
}

/**
 * The settings for a page or an email. Never throws: when the read fails, the defaults are used and the failure is
 * logged, so a settings problem cannot take a Portal page down. React `cache` gives one read per request (the layout,
 * its metadata and the page share it); outside a server render (the worker, tests) it simply calls through.
 */
export const getSettings: () => Promise<SiteSettings> = cache(async () => {
  try {
    return await readSettings();
  } catch (err) {
    logger.error("settings could not be read: the defaults are used", { component: "settings", err: err instanceof Error ? err.name : typeof err });
    return fromRows([]);
  }
});

/** Spec §10: the policy passes the allow-list before it is saved. A text with no words (an empty paragraph) is no policy. */
function cleanPolicy(html: string): string {
  const clean = sanitizeHtml(html);
  return stripHtml(clean).trim() ? clean : "";
}

/** Save the whole settings form. Thai is the base language of the policy: English alone is refused (plan 1F decision 10). */
export async function saveSettings(input: SettingsInput): Promise<SiteSettings> {
  const next: SiteSettings = {
    siteName: { th: input.siteName.th, en: input.siteName.en },
    contactEmail: input.contactEmail || null,
    privacyPolicy: { th: cleanPolicy(input.privacyPolicy.th), en: cleanPolicy(input.privacyPolicy.en) },
  };
  if (next.privacyPolicy.en && !next.privacyPolicy.th) {
    throw new AppError("POLICY_TH_REQUIRED", "ต้องมีนโยบายฉบับภาษาไทยก่อนจึงบันทึกฉบับภาษาอังกฤษได้", 422);
  }

  const values: Record<SettingKey, Prisma.InputJsonValue> = {
    siteName: next.siteName,
    contactEmail: next.contactEmail ?? "",
    privacyPolicy: next.privacyPolicy,
  };
  await prisma.$transaction(
    SETTING_KEYS.map((key) => prisma.setting.upsert({ where: { key }, create: { key, value: values[key] }, update: { value: values[key] } })),
  );
  return next;
}

/** The policy for a page in `locale`, sanitized again before it is shown (spec §10). Null: no policy is published. */
export function preparePolicy(settings: SiteSettings, locale: Locale): { html: string; contentLocale: Locale } | null {
  const policy = policyFor(settings, locale);
  return policy ? { html: sanitizeHtml(policy.html), contentLocale: policy.contentLocale } : null;
}
