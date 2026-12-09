import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { sendMail, loggerError } = vi.hoisted(() => ({
  sendMail: vi.fn(async () => undefined),
  loggerError: vi.fn(),
}));
vi.mock("./mailer", () => ({ sendMail }));
vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: loggerError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { enqueueEmail } from "./email.queue";

const job = { to: "reader@example.com", template: "test", vars: { siteName: "U-FAQ" }, locale: "en" } as const;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("enqueueEmail without Redis (unit-test mode)", () => {
  it("renders the template and sends it in process", async () => {
    await enqueueEmail(job);
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalledOnce());
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "reader@example.com", subject: "Test email from U-FAQ" }),
    );
    expect(loggerError).not.toHaveBeenCalled();
  });

  it("logs a failed send and does not reject", async () => {
    sendMail.mockRejectedValueOnce(new Error("smtp down"));
    await expect(enqueueEmail(job)).resolves.toBeUndefined();
    await vi.waitFor(() => expect(loggerError).toHaveBeenCalledOnce());
    expect(loggerError.mock.calls[0][1]).toMatchObject({ template: "test", err: "smtp down" });
  });
});
