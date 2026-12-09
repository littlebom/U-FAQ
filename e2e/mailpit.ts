const MAILPIT = process.env.MAILPIT_API ?? "http://localhost:8026";

type Search = { messages: Array<{ ID: string }> };

/** Wait for the newest email to `to` and return the sign-in link in it. */
export async function waitForMagicLink(to: string, timeoutMs = 30_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as Search;
    const id = search.messages[0]?.ID;
    if (id) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text: string };
      const link = /https?:\/\/\S+\/api\/auth\/magic-link\/verify\S+/.exec(message.Text)?.[0];
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("no sign-in email arrived");
}
