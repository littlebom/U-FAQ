import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { sendMailMock, createTransport } = vi.hoisted(() => {
  const sendMailMock = vi.fn(async () => ({ messageId: "1" }));
  return { sendMailMock, createTransport: vi.fn(() => ({ sendMail: sendMailMock })) };
});
vi.mock("nodemailer", () => ({ default: { createTransport } }));

import { SmtpNotConfiguredError, sendMail } from "./mailer";

const message = { to: "reader@example.com", subject: "s", html: "<p>h</p>", text: "h" };
const saved = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SMTP_HOST = "smtp.example.com";
  process.env.SMTP_PORT = "587";
  process.env.SMTP_USER = "";
  process.env.SMTP_PASS = "";
  process.env.MAIL_FROM = "U-FAQ <no-reply@example.com>";
});

afterEach(() => {
  process.env = { ...saved };
});

describe("sendMail", () => {
  it("sends through the configured host with the configured sender", async () => {
    await sendMail(message);
    expect(createTransport).toHaveBeenCalledWith({ host: "smtp.example.com", port: 587, secure: false });
    expect(sendMailMock).toHaveBeenCalledWith({ from: "U-FAQ <no-reply@example.com>", ...message });
  });

  it("authenticates only when both user and password are set", async () => {
    process.env.SMTP_USER = "user";
    process.env.SMTP_PASS = "pass";
    await sendMail(message);
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ auth: { user: "user", pass: "pass" } }));
  });

  it("uses implicit TLS on port 465", async () => {
    process.env.SMTP_PORT = "465";
    await sendMail(message);
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 465, secure: true }));
  });

  it("throws instead of pretending to send when SMTP is not configured", async () => {
    process.env.SMTP_HOST = "";
    await expect(sendMail(message)).rejects.toBeInstanceOf(SmtpNotConfiguredError);
    expect(sendMailMock).not.toHaveBeenCalled();
  });
});
