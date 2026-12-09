import { z } from "zod";
import type { SiteSettings } from "./settings";

const siteName = z.strictObject({ th: z.string().trim().max(100), en: z.string().trim().max(100) });
const policy = z.strictObject({ th: z.string().max(200_000), en: z.string().max(200_000) });

/** The whole settings form, sent with PUT. `contactEmail` is "" (none) or an email address. */
export const settingsInput = z.strictObject({
  siteName,
  contactEmail: z.string().trim().pipe(z.union([z.literal(""), z.email().max(320)])),
  privacyPolicy: policy,
});

export type SettingsInput = z.infer<typeof settingsInput>;

const storedPair = z.object({ th: z.string(), en: z.string() });
const storedEmail = z.email();

/** The settings from the rows of the `settings` table. A missing row, or a value of the wrong shape, counts as empty. */
export function fromRows(rows: ReadonlyArray<{ key: string; value: unknown }>): SiteSettings {
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const name = storedPair.safeParse(byKey.get("siteName"));
  const email = storedEmail.safeParse(byKey.get("contactEmail"));
  const text = storedPair.safeParse(byKey.get("privacyPolicy"));
  return {
    siteName: name.success ? { th: name.data.th, en: name.data.en } : { th: "", en: "" },
    contactEmail: email.success ? email.data : null,
    privacyPolicy: text.success ? { th: text.data.th, en: text.data.en } : { th: "", en: "" },
  };
}
