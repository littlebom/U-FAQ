import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { sendMail, loggerError } = vi.hoisted(() => ({
  sendMail: vi.fn(async () => undefined),
  loggerError: vi.fn(),
}));
vi.mock("./mailer", () => ({ sendMail }));
vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: loggerError, info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { EMAIL_JOB_OPTIONS, enqueueEmail, isFinalFailure, onEmailJobFailed, processEmailJob, reportEmailOutcome, setEmailOutcomeHandler } from "./email.queue";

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

describe("EMAIL_JOB_OPTIONS", () => {
  it("keeps no finished job, and a failed one for an hour at most: a job holds an address and may hold a sign-in link", () => {
    expect(EMAIL_JOB_OPTIONS.removeOnComplete).toBe(true);
    expect(EMAIL_JOB_OPTIONS.removeOnFail).toEqual({ age: 3600, count: 100 });
    expect(EMAIL_JOB_OPTIONS.attempts).toBe(3);
  });
});

describe("the outcome of a job", () => {
  it("knows the last failed attempt from the others", () => {
    expect(isFinalFailure({ attemptsMade: 1, opts: { attempts: 3 } })).toBe(false);
    expect(isFinalFailure({ attemptsMade: 3, opts: { attempts: 3 } })).toBe(true);
    expect(isFinalFailure({ attemptsMade: 1, opts: {} })).toBe(true);
    expect(isFinalFailure(undefined)).toBe(false);
  });

  it("tells the handler 'sent' or 'failed' for a job that names a question, and nothing for other jobs", async () => {
    const seen: Array<[string | undefined, string]> = [];
    setEmailOutcomeHandler((job, outcome) => void seen.push([job.questionId, outcome]));
    const answered = { to: "a@example.com", locale: "th" as const, template: "test" as const, vars: { siteName: "U" }, questionId: "q1" };
    await reportEmailOutcome(answered, "sent");
    await reportEmailOutcome(answered, "failed");
    await reportEmailOutcome({ ...answered, questionId: undefined }, "sent");
    expect(seen).toEqual([["q1", "sent"], ["q1", "failed"]]);
    setEmailOutcomeHandler(null);
  });

  it("never lets a throwing handler fail the caller", async () => {
    setEmailOutcomeHandler(() => {
      throw new Error("db down");
    });
    await expect(reportEmailOutcome({ to: "a@example.com", locale: "th", template: "test", vars: { siteName: "U" }, questionId: "q1" }, "sent")).resolves.toBeUndefined();
    setEmailOutcomeHandler(null);
  });
});

describe("the outcome reported for an asker's email", () => {
  const answered = { to: "asker@example.com", locale: "th" as const, template: "test" as const, vars: { siteName: "U" }, questionId: "q1" };

  it("inline (no worker): 'sent' after the send", async () => {
    const seen: string[] = [];
    setEmailOutcomeHandler((_job, outcome) => void seen.push(outcome));
    await enqueueEmail(answered);
    await vi.waitFor(() => expect(seen).toEqual(["sent"]));
    expect(sendMail).toHaveBeenCalledOnce();
    setEmailOutcomeHandler(null);
  });

  it("inline (no worker): 'failed' when the send is refused", async () => {
    const seen: string[] = [];
    setEmailOutcomeHandler((_job, outcome) => void seen.push(outcome));
    sendMail.mockRejectedValueOnce(new Error("smtp down"));
    await enqueueEmail(answered);
    await vi.waitFor(() => expect(seen).toEqual(["failed"]));
    setEmailOutcomeHandler(null);
  });

  it("the worker's failure listener reports only the last attempt, and logs every one", async () => {
    const seen: string[] = [];
    setEmailOutcomeHandler((_job, outcome) => void seen.push(outcome));
    const attempt = (attemptsMade: number) => ({ data: answered, attemptsMade, opts: { attempts: 3 } });
    await onEmailJobFailed(attempt(1), new Error("smtp down"));
    await onEmailJobFailed(attempt(2), new Error("smtp down"));
    expect(seen).toEqual([]);
    await onEmailJobFailed(attempt(3), new Error("smtp down"));
    expect(seen).toEqual(["failed"]);
    await onEmailJobFailed(undefined, new Error("smtp down"));
    expect(seen).toEqual(["failed"]);
    expect(loggerError).toHaveBeenCalledTimes(4);
    setEmailOutcomeHandler(null);
  });
});
