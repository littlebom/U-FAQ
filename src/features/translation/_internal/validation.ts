import { z } from "zod";

/** The body of POST /api/v1/admin/articles/[id]/translation-draft. `overwrite: true` says the person agreed to replace the existing English (spec §6 step 2). */
export const translationDraftInput = z.strictObject({ overwrite: z.boolean().default(false) });
