import { beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock is hoisted above the imports, so the mocks it uses must be created with vi.hoisted.
const { enqueueEmail, findMany } = vi.hoisted(() => ({
  enqueueEmail: vi.fn<(job: unknown) => Promise<void>>(async () => undefined),
  findMany: vi.fn(),
}));
vi.mock("@/shared/lib/email/email.queue", () => ({ enqueueEmail }));
vi.mock("@/shared/lib/infra/prisma", () => ({ prisma: { setting: { findMany } } }));
vi.mock("@/shared/lib/infra/logger", () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));

import { deliverMagicLink } from "./magic-link-mail";

const url = (locale: string) => `http://localhost:3010/api/auth/magic-link/verify?token=abc&callbackURL=%2F${locale}%2Faccount`;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("deliverMagicLink", () => {
  it("names the site as an admin set it, in the language of the page that asked", async () => {
    findMany.mockResolvedValue([{ key: "siteName", value: { th: "ศูนย์ช่วยเหลือนิสิต", en: "" } }]);

    await deliverMagicLink({ email: "reader@example.com", url: url("th") });
    await deliverMagicLink({ email: "reader@example.com", url: url("en") });

    expect(enqueueEmail).toHaveBeenNthCalledWith(1, {
      to: "reader@example.com",
      locale: "th",
      template: "magic-link",
      vars: { siteName: "ศูนย์ช่วยเหลือนิสิต", url: url("th"), minutes: 15 },
    });
    expect(enqueueEmail.mock.calls[1][0]).toMatchObject({ locale: "en", vars: { siteName: "U-FAQ Help Center" } });
  });

  it("still sends, with the built-in name, when the settings cannot be read", async () => {
    findMany.mockRejectedValue(new Error("down"));
    await deliverMagicLink({ email: "reader@example.com", url: url("th") });
    expect(enqueueEmail.mock.calls[0][0]).toMatchObject({ vars: { siteName: "ศูนย์ช่วยเหลือ U-FAQ" } });
  });
});
