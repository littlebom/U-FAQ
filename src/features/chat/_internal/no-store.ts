/**
 * Every answer of the chat routes is one person's (or says whether the chatbot is open right now): no shared cache, no
 * browser cache. The URL of a conversation is the same for everyone; the token in a header is what tells callers apart.
 */
export function noStore<R extends Response>(response: R): R {
  response.headers.set("Cache-Control", "no-store");
  return response;
}
