import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { deleteQuestionsOfUser } from "@/features/questions/cleanup";
import { prisma } from "@/shared/lib/infra/prisma";
import { QueueUnavailableError } from "@/shared/lib/infra/queue/define-queue";
import { AppError, isWriteConflict } from "@/shared/lib/utils/errors";
import { readAuthEnv } from "./auth-env";
import { MAGIC_LINK_MINUTES } from "./magic-link-mail";
import { enqueueMagicLink } from "./magic-link-queue";
import { mapMicrosoftProfile } from "./policies";
import { closeAdminBeforeDelete } from "./users.service";

const env = readAuthEnv(process.env);

/**
 * The better-auth instance (spec §5). The numbered decisions are in docs/superpowers/plans/2026-12-09-u-faq-1b-auth-theme.md.
 * - Microsoft 365 (Entra ID, Chula's tenant only) when ENTRA_* are set; accounts link to pre-created staff rows by email.
 * - Email links for USER accounts only. Every request is queued without a lookup; the worker decides, so staff and admin
 *   addresses get the same answer, in the same time, even while Redis is down.
 * - Email + password only for accounts made by `npm run admin:create`: sign-up is off.
 */
export const auth = betterAuth({
  appName: "U-FAQ",
  baseURL: env.appUrl,
  secret: env.secret,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  advanced: {
    database: { generateId: "uuid" },
    // The rate limiter's client IP: one header our reverse proxy sets (CLIENT_IP_HEADER) and, for an appending proxy chain,
    // our proxies' addresses (TRUSTED_PROXIES). See README "Production: client IP and rate limits".
    ipAddress: env.ipAddress,
  },
  emailAndPassword: { enabled: true, disableSignUp: true },
  socialProviders: env.entra
    ? {
        microsoft: {
          clientId: env.entra.clientId,
          clientSecret: env.entra.clientSecret,
          tenantId: env.entra.tenantId,
          prompt: "select_account",
          disableProfilePhoto: true,
          mapProfileToUser: mapMicrosoftProfile,
        },
      }
    : {},
  account: { accountLinking: { enabled: true, trustedProviders: ["microsoft"] } },
  user: {
    additionalFields: {
      role: { type: ["USER", "STAFF", "SUPERVISOR", "ADMIN"], required: false, defaultValue: "USER", input: false },
      isActive: { type: "boolean", required: false, defaultValue: true, input: false },
      locale: { type: ["th", "en"], required: false, defaultValue: "th", input: false },
    },
    deleteUser: {
      enabled: true,
      // The check and the step that takes the ADMIN away are one transaction under the admin lock (users.service.ts):
      // two ADMINs who delete their accounts at the same moment cannot both pass.
      // Once the account may go, its questions go first with their files (the cascade would leave the files, spec 2 §9),
      // then the questions assigned to it are released.
      beforeDelete: async (user) => {
        try {
          await closeAdminBeforeDelete(user.id);
          // The account's own questions go first: a staff member assigned their own question must not have the desk
          // emailed "new question" about one deleted a moment later (final review, F5).
          await deleteQuestionsOfUser(user.id);
          // What this person was answering goes back to the desk before the row is gone (spec 2 §5); a dynamic import,
          // because the questions feature's notifier reaches features that import auth.
          const { releaseQuestionsOf } = await import("@/features/questions/staff-exit");
          await releaseQuestionsOf(user.id);
        } catch (error) {
          if (error instanceof AppError && error.code === "LAST_ADMIN") {
            throw new APIError("CONFLICT", { code: "LAST_ADMIN", message: "The last active admin cannot delete their account" });
          }
          // runAdminSetChange retries a deadlock once; a second one is a conflict to try again, not a server error
          if (isWriteConflict(error)) {
            throw new APIError("CONFLICT", { code: "CONFLICT", message: "Another change to the admins ran at the same time; try again" });
          }
          throw error;
        }
      },
    },
  },
  rateLimit: { storage: "database" },
  // PATCH /api/v1/account is the one way to change a profile: it validates the name and language
  disabledPaths: ["/update-user"],
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { isActive: true } });
          if (!user?.isActive) {
            throw new APIError("FORBIDDEN", { code: "ACCOUNT_DISABLED", message: "This account is disabled" });
          }
        },
      },
    },
  },
  onAPIError: { errorURL: "/th/login" },
  plugins: [
    magicLink({
      expiresIn: MAGIC_LINK_MINUTES * 60,
      storeToken: "hashed", // the verifications table keeps a SHA-256 of the token, never the token itself
      sendMagicLink: async ({ email, url }) => {
        try {
          await enqueueMagicLink({ email, url });
        } catch (err) {
          if (err instanceof QueueUnavailableError) {
            throw new APIError("SERVICE_UNAVAILABLE", { code: "EMAIL_UNAVAILABLE", message: "Email is temporarily unavailable" });
          }
          throw err;
        }
      },
    }),
    nextCookies(), // must stay last
  ],
});

export type AuthSession = typeof auth.$Infer.Session;

export function isMicrosoftEnabled(): boolean {
  return env.entra !== null;
}
