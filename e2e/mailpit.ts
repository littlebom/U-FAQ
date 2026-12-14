const MAILPIT = process.env.MAILPIT_API ?? "http://127.0.0.1:8026";

type Search = { messages: Array<{ ID: string }> };

/** GET a Mailpit API path as JSON, with a clear error when Mailpit is down or answers with an error status. */
async function mailpitJson<T>(apiPath: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${MAILPIT}${apiPath}`);
  } catch (error) {
    throw new Error(`Mailpit API unreachable at ${MAILPIT} (is \`npm run db:up\` running?)`, { cause: error });
  }
  if (!res.ok) throw new Error(`Mailpit API returned HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Wait for the newest email to `to` whose subject or text matches `pattern`, and return the match. */
export async function waitForMail(to: string, pattern: RegExp, timeoutMs = 30_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = await mailpitJson<Search>(`/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    for (const { ID } of search.messages) {
      const message = await mailpitJson<{ Subject: string; Text: string }>(`/api/v1/message/${ID}`);
      const found = pattern.exec(`${message.Subject}\n${message.Text}`)?.[0];
      if (found) return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("no matching email arrived");
}

/** Wait for the newest email to `to` and return the sign-in link in it. */
export const waitForMagicLink = (to: string, timeoutMs = 30_000) =>
  waitForMail(to, /https?:\/\/\S+\/api\/auth\/magic-link\/verify\S+/, timeoutMs);

/** The asker's own link from a question email. */
export const waitForQuestionLink = (to: string) => waitForMail(to, /https?:\/\/\S+\/(?:th|en)\/questions\/[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}/);

/** The desk's link to a question, from a desk email (`question-new`, `question-assigned`, `question-review`). `id`: only that question's link. */
export const waitForDeskLink = (to: string, id?: string) =>
  waitForMail(to, id ? new RegExp(`https?:\\/\\/\\S+\\/admin\\/questions\\/${id}`) : /https?:\/\/\S+\/admin\/questions\/[0-9a-f-]{36}/);
