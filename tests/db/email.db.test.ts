import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { enqueueEmail, startEmailWorker } from "@/shared/lib/email/email.queue";
import { runShutdownHooks } from "@/shared/lib/infra/shutdown";

const api = process.env.MAILPIT_API!;

type MailpitList = { messages: Array<{ Subject: string; To: Array<{ Address: string }> }> };

async function inbox(): Promise<MailpitList["messages"]> {
  const res = await fetch(`${api}/api/v1/messages`);
  return ((await res.json()) as MailpitList).messages;
}

beforeEach(async () => {
  await fetch(`${api}/api/v1/messages`, { method: "DELETE" });
});

afterAll(async () => {
  await runShutdownHooks(5_000);
});

describe("send-email through Redis and SMTP", () => {
  it("delivers a queued email to the recipient in the requested language", async () => {
    startEmailWorker();
    await enqueueEmail({ to: "reader@example.com", template: "test", vars: { siteName: "U-FAQ" }, locale: "th" });

    await vi.waitFor(
      async () => {
        const hit = (await inbox()).find((m) => m.To[0]?.Address === "reader@example.com");
        expect(hit?.Subject).toBe("อีเมลทดสอบจาก U-FAQ");
      },
      { timeout: 15_000, interval: 250 },
    );
  });
});
