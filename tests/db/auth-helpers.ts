import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/shared/lib/infra/prisma";

/** Matches APP_URL in tests/db/env.ts, which is better-auth's baseURL. */
export const BASE = "http://localhost:3000";

export async function createCredentialUser(opts: {
  email: string;
  password: string;
  role?: "USER" | "STAFF" | "SUPERVISOR" | "ADMIN";
  isActive?: boolean;
}) {
  const user = await prisma.user.create({
    data: { email: opts.email, name: opts.email.split("@")[0], role: opts.role ?? "USER", isActive: opts.isActive ?? true, emailVerified: true },
  });
  await prisma.account.create({
    data: { userId: user.id, providerId: "credential", accountId: user.id, password: await hashPassword(opts.password) },
  });
  return user;
}

export function authRequest(path: string, init: { method?: "GET" | "POST"; body?: unknown; cookie?: string } = {}): Request {
  const headers: Record<string, string> = { origin: BASE };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  return new Request(path.startsWith("http") ? path : `${BASE}/api/auth${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

/** The `name=value` pairs of a response's Set-Cookie headers, ready for a Cookie header. */
export function cookiesOf(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
}

export const AUTH_TABLES = '"users", "sessions", "accounts", "verifications", "rate_limits", "articles", "article_translations"';
