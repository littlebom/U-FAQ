import type { Locale } from "@/shared/lib/i18n/config";
import { CHAT_TOKEN_HEADER } from "../constants";
import type { ChatFeedback, ConversationView, SendResult } from "../types";

/** A request's answer: the data, or the API's error code (`NETWORK` when nothing came back, `UNKNOWN` for an answer that is not the API's). */
export type ApiOutcome<T> = { ok: true; data: T } | { ok: false; code: string; retryAfterSec?: number };

async function call<T>(url: string, init: RequestInit, token: string | null): Promise<ApiOutcome<T>> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("content-type", "application/json");
  // The token travels in a header only: never in a URL, where a log or a referrer would keep it.
  if (token) headers.set(CHAT_TOKEN_HEADER, token);
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    return { ok: false, code: "NETWORK" };
  }
  type Envelope = { success?: boolean; data?: T; error?: { code?: string } } | null;
  let body: Envelope;
  try {
    body = (await response.json()) as Envelope;
  } catch {
    body = null;
  }
  if (response.ok && body?.success) return { ok: true, data: (body.data ?? null) as T };
  const retry = Number(response.headers.get("retry-after"));
  const code = body?.error?.code;
  return { ok: false, code: typeof code === "string" ? code : "UNKNOWN", ...(Number.isFinite(retry) && retry > 0 ? { retryAfterSec: retry } : {}) };
}

export function postMessage(body: { conversationId?: string; locale: Locale; message: string }, token: string | null): Promise<ApiOutcome<SendResult>> {
  return call("/api/v1/public/chat/messages", { method: "POST", body: JSON.stringify(body) }, token);
}

export function fetchConversation(id: string, token: string | null): Promise<ApiOutcome<ConversationView>> {
  return call(`/api/v1/public/chat/conversations/${encodeURIComponent(id)}`, { method: "GET" }, token);
}

export function putFeedback(turnId: string, feedback: ChatFeedback | null, token: string | null): Promise<ApiOutcome<{ id: string; feedback: ChatFeedback | null }>> {
  return call(`/api/v1/public/chat/turns/${encodeURIComponent(turnId)}/feedback`, { method: "PUT", body: JSON.stringify({ feedback }) }, token);
}

export function deleteConversation(id: string): Promise<ApiOutcome<null>> {
  return call(`/api/v1/account/chat/conversations/${encodeURIComponent(id)}`, { method: "DELETE" }, null);
}
