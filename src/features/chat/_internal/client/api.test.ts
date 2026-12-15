import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteConversation, fetchConversation, postMessage, putFeedback } from "./api";

const ID = "0b0f6f0e-0000-4000-8000-000000000001";
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
function stub(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
afterEach(() => vi.unstubAllGlobals());

describe("the chatbot's requests", () => {
  it("posts a message as JSON, with the token in its header and never in the URL or the body", async () => {
    const fetchMock = stub(json(201, { success: true, data: { conversationId: ID, turn: { id: "1" } } }));
    const outcome = await postMessage({ conversationId: ID, locale: "th", message: "ลงทะเบียน" }, "tok");
    expect(outcome).toEqual({ ok: true, data: { conversationId: ID, turn: { id: "1" } } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/public/chat/messages");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("x-chat-token")).toBe("tok");
    expect(JSON.parse(init.body as string)).toEqual({ conversationId: ID, locale: "th", message: "ลงทะเบียน" });
  });

  it("sends no token header when there is no token", async () => {
    const fetchMock = stub(json(201, { success: true, data: {} }));
    await postMessage({ locale: "en", message: "hi there" }, null);
    expect(new Headers((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers).has("x-chat-token")).toBe(false);
  });

  it("reads the code of a refusal and its Retry-After", async () => {
    stub(json(429, { success: false, error: { code: "RATE_LIMITED", message: "x" } }, { "retry-after": "90" }));
    expect(await postMessage({ locale: "th", message: "ก" }, null)).toEqual({ ok: false, code: "RATE_LIMITED", retryAfterSec: 90 });
    stub(json(503, { success: false, error: { code: "CHAT_BUDGET_REACHED", message: "x" } }));
    expect(await postMessage({ locale: "th", message: "ก" }, null)).toEqual({ ok: false, code: "CHAT_BUDGET_REACHED" });
  });

  it("answers NETWORK when the request fails and UNKNOWN for an answer it cannot read", async () => {
    stub(new TypeError("failed to fetch"));
    expect(await postMessage({ locale: "th", message: "ก" }, null)).toEqual({ ok: false, code: "NETWORK" });
    stub(new Response("<html>", { status: 502 }));
    expect(await postMessage({ locale: "th", message: "ก" }, null)).toEqual({ ok: false, code: "UNKNOWN" });
  });

  it("gets a conversation, puts a mark and deletes a conversation at the right addresses", async () => {
    let fetchMock = stub(json(200, { success: true, data: { id: ID, turns: [] } }));
    expect(await fetchConversation(ID, "tok")).toEqual({ ok: true, data: { id: ID, turns: [] } });
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe(`/api/v1/public/chat/conversations/${ID}`);

    fetchMock = stub(json(200, { success: true, data: { id: "t1", feedback: "UP" } }));
    expect(await putFeedback("t1", "UP", null)).toEqual({ ok: true, data: { id: "t1", feedback: "UP" } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/public/chat/turns/t1/feedback");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ feedback: "UP" });

    fetchMock = stub(json(200, { success: true }));
    expect(await deleteConversation(ID)).toEqual({ ok: true, data: null });
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe(`/api/v1/account/chat/conversations/${ID}`);
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].method).toBe("DELETE");
  });
});
