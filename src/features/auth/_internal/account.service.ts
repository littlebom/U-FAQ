import "server-only";
import { z } from "zod";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import { prisma } from "@/shared/lib/infra/prisma";

export const profileInput = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    locale: z.enum(LOCALES).optional(),
  })
  .refine((value) => value.name !== undefined || value.locale !== undefined, { message: "nothing to update" });

export type ProfileInput = z.infer<typeof profileInput>;

/** Change the signed-in person's own name and language. Role and active state are never changed here. */
export async function updateProfile(userId: string, input: ProfileInput): Promise<{ name: string; locale: Locale }> {
  return prisma.user.update({
    where: { id: userId },
    data: input,
    select: { name: true, locale: true },
  });
}
