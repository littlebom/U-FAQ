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

/** Wait for the newest email to `to` and return the sign-in link in it. */
export async function waitForMagicLink(to: string, timeoutMs = 30_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = await mailpitJson<Search>(`/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const id = search.messages[0]?.ID;
    if (id) {
      const message = await mailpitJson<{ Text: string }>(`/api/v1/message/${id}`);
      const link = /https?:\/\/\S+\/api\/auth\/magic-link\/verify\S+/.exec(message.Text)?.[0];
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("no sign-in email arrived");
}
