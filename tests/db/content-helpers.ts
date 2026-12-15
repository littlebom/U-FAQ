import { auth } from "@/features/auth/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { BASE, authRequest, cookiesOf, createCredentialUser } from "./auth-helpers";

const CONTENT_TABLES =
  '"chat_turn_sources", "chat_turns", "chat_conversations", "users", "sessions", "accounts", "verifications", "rate_limits", "question_events", "question_attachments", "questions", "article_chunks", "article_translations", "articles", "category_translations", "categories"';

export async function resetContent(): Promise<void> {
  await prisma.$executeRawUnsafe(`TRUNCATE ${CONTENT_TABLES} CASCADE`);
}

/**
 * Creates an account with this role and signs it in. The test file that imports this must mock "better-auth/next-js"
 * the way tests/db/account-api.db.test.ts does, before its imports.
 */
export async function signedIn(role: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN"): Promise<{ cookie: string; userId: string }> {
  const email = `${role.toLowerCase()}@example.com`;
  const user = await createCredentialUser({ email, password: "a-long-password-1", role });
  const res = await auth.handler(authRequest("/sign-in/email", { body: { email, password: "a-long-password-1" } }));
  return { cookie: cookiesOf(res), userId: user.id };
}

/** A request to an API route. Requests that change data carry the app's own Origin unless `origin` says otherwise (null: none). */
export function apiRequest(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  opts: { cookie?: string; body?: unknown; rawBody?: string; origin?: string | null } = {},
): Request {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = opts.cookie;
  const origin = opts.origin === undefined ? BASE : opts.origin;
  if (origin && method !== "GET") headers.origin = origin;
  const body = opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body));
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(`${BASE}${path}`, { method, headers, body });
}

/** The second argument of a dynamic route handler. */
export function ctx<T extends Record<string, string>>(params: T): { params: Promise<T> } {
  return { params: Promise.resolve(params) };
}
