import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { sendMail, loggerError } = vi.hoisted(() => ({
  sendMail: vi.fn(async () => undefined),
  loggerError: vi.fn(),
}));
vi.mock("./mailer", () => ({ sendMail }));
vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: loggerError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { enqueueEmail, processEmailJob } from "./email.queue";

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
    // the message is not logged: nodemailer echoes recipient addresses in it
    expect(loggerError.mock.calls[0][1]).toMatchObject({ template: "test", err: "Error" });
  });

  it("logs the error name and code, never the message with the recipient address", async () => {
    const rejected = Object.assign(new Error("550 5.1.1 <reader@example.com>: Recipient address rejected"), { code: "EENVELOPE", responseCode: 550 });
    sendMail.mockRejectedValueOnce(rejected);
    await enqueueEmail(job);
    await vi.waitFor(() => expect(loggerError).toHaveBeenCalledOnce());
    const ctx = loggerError.mock.calls[0][1];
    expect(ctx).toMatchObject({ err: "Error", code: "EENVELOPE", responseCode: 550 });
    expect(JSON.stringify(ctx)).not.toContain("reader@example.com");
  });
});

describe("processEmailJob", () => {
  it("rejects a comma-joined recipient list and sends nothing", async () => {
    await expect(processEmailJob({ ...job, to: "a@x.com, b@y.com" })).rejects.toThrow();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("rejects a value that is not an address", async () => {
    await expect(processEmailJob({ ...job, to: "not-an-address" })).rejects.toThrow();
    expect(sendMail).not.toHaveBeenCalled();
  });
});
