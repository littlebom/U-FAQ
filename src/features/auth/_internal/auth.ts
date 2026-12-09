import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { QueueUnavailableError } from "@/shared/lib/infra/queue/define-queue";
import { readAuthEnv } from "./auth-env";
import { deliverMagicLink, MAGIC_LINK_MINUTES } from "./magic-link-mail";
import { magicLinkAllowed, mapMicrosoftProfile, wouldRemoveLastAdmin } from "./policies";

const env = readAuthEnv(process.env);

/**
 * The better-auth instance (spec §5). The numbered decisions are in docs/superpowers/plans/2026-12-09-u-faq-1b-auth-theme.md.
 * - Microsoft 365 (Entra ID, Chula's tenant only) when ENTRA_* are set; accounts link to pre-created staff rows by email.
 * - Email links for USER accounts only; staff and admin addresses get the same answer but no email.
 * - Email + password only for accounts made by `npm run admin:create`: sign-up is off.
 */
export const auth = betterAuth({
  appName: "U-FAQ",
  baseURL: env.appUrl,
  secret: env.secret,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  advanced: { database: { generateId: "uuid" } },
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
      role: { type: ["USER", "STAFF", "ADMIN"], required: false, defaultValue: "USER", input: false },
      isActive: { type: "boolean", required: false, defaultValue: true, input: false },
      locale: { type: ["th", "en"], required: false, defaultValue: "th", input: false },
    },
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        const target = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, isActive: true } });
        if (!target) return;
        const activeAdminCount = await prisma.user.count({ where: { role: "ADMIN", isActive: true } });
        if (wouldRemoveLastAdmin({ ...target, activeAdminCount })) {
          throw new APIError("BAD_REQUEST", { code: "LAST_ADMIN", message: "The last active admin cannot delete their account" });
        }
      },
    },
  },
  rateLimit: { storage: "database" },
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
      sendMagicLink: async ({ email, url }) => {
        const user = await prisma.user.findUnique({
          where: { email: email.toLowerCase() },
          select: { role: true, isActive: true },
        });
        if (!magicLinkAllowed(user)) {
          logger.info("magic link not sent: the account is not eligible", { component: "auth" });
          return;
        }
        try {
          await deliverMagicLink({ email, url });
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
