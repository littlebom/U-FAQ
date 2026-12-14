import { existsSync, readdirSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
// The desk service registers the outcome listener when the questions feature loads.
vi.mock("@/shared/lib/email/email.queue", () => ({ enqueueEmail: vi.fn(() => Promise.resolve()), setEmailOutcomeHandler: vi.fn() }));

import { POST as askRoute } from "@/app/api/v1/public/questions/route";
import { GET as fileRoute } from "@/app/api/v1/public/questions/[ref]/attachments/[attachmentId]/route";
import { POST as verifyRoute } from "@/app/api/v1/public/questions/[ref]/verify/route";
import { askEmailLimitKey, refOfQuestion } from "@/features/questions/server";
import { saveQuestionSettings } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { RATE_LIMIT_KEY_PREFIX } from "@/shared/lib/infra/rate-limit";
import { redis } from "@/shared/lib/infra/redis";
import { resetContent, signedIn } from "./content-helpers";

const BASE = process.env.APP_URL!;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3, 4]);
const ip = () => `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
/** Every file in the test upload directory, compared before and after. */
const filesOnDisk = () => (existsSync(process.env.UPLOAD_DIR!) ? readdirSync(process.env.UPLOAD_DIR!).sort() : []);
const address = () => `asker-${Math.random().toString(36).slice(2, 10)}@example.com`;

type Fields = Record<string, string>;
const fields = (extra: Fields = {}): Fields => ({
  title: "ขอใบรับรองได้ที่ไหน",
  body: "ต้องใช้เอกสารอะไรบ้างครับ",
  locale: "th",
  name: "สมชาย",
  email: address(),
  ...extra,
});

/**
 * A form the way a browser sends it: a `Request` built from FormData carries no Content-Length, so the body is encoded
 * once here and both headers are set explicitly. `length: null` leaves Content-Length out.
 */
async function ask(
  data: Fields,
  opts: { files?: Array<{ name: string; bytes: Uint8Array<ArrayBuffer>; type?: string }>; cookie?: string; from?: string; origin?: string | null; length?: string | null } = {},
) {
  const form = new FormData();
  for (const [key, value] of Object.entries(data)) form.set(key, value);
  for (const file of opts.files ?? []) form.append("files", new File([file.bytes], file.name, { type: file.type ?? "image/png" }));
  const encoded = new Response(form);
  const body = await encoded.arrayBuffer();
  const headers: Record<string, string> = { "x-forwarded-for": opts.from ?? ip(), "content-type": encoded.headers.get("content-type")! };
  if (opts.length !== null) headers["content-length"] = opts.length ?? String(body.byteLength);
  if (opts.origin !== null) headers.origin = opts.origin ?? BASE;
  if (opts.cookie) headers.cookie = opts.cookie;
  return askRoute(new Request(`${BASE}/api/v1/public/questions`, { method: "POST", headers, body }));
}

const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;
const verify = (ref: string, from = ip(), origin: string | null = BASE) =>
  verifyRoute(
    new Request(`${BASE}/api/v1/public/questions/${ref}/verify`, { method: "POST", headers: { "x-forwarded-for": from, ...(origin ? { origin } : {}) } }),
    { params: Promise.resolve({ ref }) },
  );
const download = (ref: string, attachmentId: string, from = ip()) =>
  fileRoute(new Request(`${BASE}/api/v1/public/questions/${ref}/attachments/${attachmentId}`, { headers: { "x-forwarded-for": from } }), {
    params: Promise.resolve({ ref, attachmentId }),
  });

/**
 * `user@example.com` is the one fixed address here, and its hourly counter outlives a run in Redis db 15: clear it, so
 * that a second run within the hour does not meet 429. Every other address and client in this file is random.
 */
async function resetAccountAskLimit() {
  const keys = await redis!.keys(`${RATE_LIMIT_KEY_PREFIX}${askEmailLimitKey("user@example.com")}:*`);
  if (keys.length > 0) await redis!.del(...keys);
}

beforeEach(async () => {
  await resetContent();
  await resetAccountAskLimit();
  await prisma.setting.deleteMany();
  await saveQuestionSettings({ questionMode: "OPEN", answerReview: false });
  vi.mocked(enqueueEmail).mockClear();
});

afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("POST /api/v1/public/questions", () => {
  it("stores an anonymous question with a file and does not give the link away", async () => {
    const res = await ask(fields(), { files: [{ name: "photo.png", bytes: PNG }] });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ success: true, data: { status: "PENDING_VERIFY" } });
    expect(await prisma.question.findFirstOrThrow({ include: { attachments: true } })).toMatchObject({
      status: "PENDING_VERIFY",
      attachments: [{ fileName: "photo.png", mimeType: "image/png" }],
    });
  });

  it("answers the same to an address that has an account as to one that has none", async () => {
    await signedIn("USER");
    const known = await ask(fields({ email: "user@example.com" }));
    const unknown = await ask(fields());
    expect(known.status).toBe(201);
    expect(await known.json()).toEqual(await unknown.json());
    expect(await prisma.question.count({ where: { userId: null, status: "PENDING_VERIFY" } })).toBe(2);
  });

  it("stores a signed-in question as open, from the account, and answers its link", async () => {
    const { cookie, userId } = await signedIn("USER");
    const res = await ask({ title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้างครับ", locale: "en" }, { cookie });
    expect(res.status).toBe(201);
    const row = await prisma.question.findFirstOrThrow();
    expect(row).toMatchObject({ status: "OPEN", userId, askerEmail: "user@example.com", locale: "en" });
    expect(await res.json()).toEqual({ success: true, data: { status: "OPEN", ref: refOfQuestion(row.id) } });
  });

  it("follows the mode: closed refuses everyone, login refuses the anonymous", async () => {
    const { cookie } = await signedIn("USER");
    await saveQuestionSettings({ questionMode: "LOGIN", answerReview: false });
    const anonymous = await ask(fields());
    expect(anonymous.status).toBe(403);
    expect(await code(anonymous)).toBe("LOGIN_REQUIRED");
    expect((await ask({ title: "ขอใบรับรองได้ที่ไหน", body: "ต้องใช้เอกสารอะไรบ้างครับ", locale: "th" }, { cookie })).status).toBe(201);

    await saveQuestionSettings({ questionMode: "CLOSED", answerReview: false });
    for (const res of [await ask(fields()), await ask(fields(), { cookie })]) {
      expect(res.status).toBe(403);
      expect(await code(res)).toBe("QUESTIONS_CLOSED");
    }
    expect(await prisma.question.count()).toBe(1);
  });

  it("refuses another origin, a body that is not a form, and bad fields, and stores nothing", async () => {
    expect((await ask(fields(), { origin: "https://evil.example" })).status).toBe(403);
    expect((await ask(fields(), { origin: null })).status).toBe(403);
    const json = await askRoute(
      new Request(`${BASE}/api/v1/public/questions`, { method: "POST", headers: { origin: BASE, "content-type": "application/json", "content-length": "2", "x-forwarded-for": ip() }, body: "{}" }),
    );
    expect(json.status).toBe(400);
    for (const bad of [fields({ title: "สั้น" }), fields({ body: "สั้น" }), fields({ email: "nope" }), fields({ name: "" }), fields({ locale: "fr" }), fields({ categoryId: "abc" })]) {
      expect((await ask(bad)).status, JSON.stringify(bad)).toBe(422);
    }
    expect(await prisma.question.count()).toBe(0);
  });

  it("refuses the whole request for one bad file", async () => {
    const wrongType = await ask(fields(), { files: [{ name: "a.png", bytes: PNG }, { name: "b.png", bytes: EXE }] });
    expect(wrongType.status).toBe(422);
    expect(await code(wrongType)).toBe("FILE_TYPE");
    const tooMany = await ask(fields(), { files: Array.from({ length: 4 }, (_, n) => ({ name: `${n}.png`, bytes: PNG })) });
    expect(await code(tooMany)).toBe("TOO_MANY_FILES");
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(PNG);
    expect(await code(await ask(fields(), { files: [{ name: "big.png", bytes: big }] }))).toBe("FILE_TOO_LARGE");
    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionAttachment.count()).toBe(0);
  });

  it("refuses an empty file with FILE_TYPE instead of dropping it", async () => {
    const res = await ask(fields(), { files: [{ name: "a.png", bytes: PNG }, { name: "empty.png", bytes: new Uint8Array(0) }] });
    expect(res.status).toBe(422);
    expect(await code(res)).toBe("FILE_TYPE");
    expect(await prisma.question.count()).toBe(0);
  });

  it("answers 503 LIMIT_UNAVAILABLE when the hourly counter cannot be reached, and stores no question and no file", async () => {
    const before = filesOnDisk();
    vi.spyOn(redis!, "incr").mockRejectedValue(new Error("redis down"));
    try {
      const res = await ask(fields(), { files: [{ name: "a.png", bytes: PNG }] });
      expect(res.status).toBe(503);
      expect(await code(res)).toBe("LIMIT_UNAVAILABLE");
      expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    } finally {
      vi.mocked(redis!.incr).mockRestore();
    }
    expect(await prisma.question.count()).toBe(0);
    expect(await prisma.questionAttachment.count()).toBe(0);
    expect(filesOnDisk()).toEqual(before);
  });

  it("refuses a request that declares more than 17 MB before reading it (413)", async () => {
    const res = await askRoute(
      new Request(`${BASE}/api/v1/public/questions`, {
        method: "POST",
        headers: { origin: BASE, "x-forwarded-for": ip(), "content-type": "multipart/form-data; boundary=x", "content-length": String(18 * 1024 * 1024) },
        body: "--x--\r\n",
      }),
    );
    expect(res.status).toBe(413);
  });

  it("refuses a request without a valid length before reading it (411)", async () => {
    for (const length of [null, "", "abc", "-1", "1.5"]) {
      const res = await ask(fields(), { length });
      expect(res.status, String(length)).toBe(411);
      expect(await code(res)).toBe("LENGTH_REQUIRED");
    }
    expect(await prisma.question.count()).toBe(0);
  });

  it("spends the hourly quota only on a question that is otherwise valid", async () => {
    const from = ip();
    for (let n = 0; n < 5; n += 1) expect((await ask(fields(), { from, files: [{ name: "a.png", bytes: EXE }] })).status).toBe(422);
    for (let n = 0; n < 5; n += 1) expect((await ask(fields(), { from })).status).toBe(201);
  });

  it("refuses the 21st attempt within ten minutes from one client, even when every attempt is invalid", async () => {
    const from = ip();
    for (let n = 0; n < 20; n += 1) expect((await ask(fields({ title: "สั้น" }), { from })).status).toBe(422);
    const refused = await ask(fields({ title: "สั้น" }), { from });
    expect(refused.status).toBe(429);
    expect(await code(refused)).toBe("RATE_LIMITED");
    expect(Number(refused.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("allows five questions an hour from one client and three from one address", async () => {
    const from = ip();
    for (let n = 0; n < 5; n += 1) expect((await ask(fields(), { from })).status).toBe(201);
    const byIp = await ask(fields(), { from });
    expect(byIp.status).toBe(429);
    expect(Number(byIp.headers.get("Retry-After"))).toBeGreaterThan(0);

    const email = address();
    for (let n = 0; n < 3; n += 1) expect((await ask(fields({ email }))).status).toBe(201);
    expect((await ask(fields({ email: email.toUpperCase() }))).status).toBe(429);
  });
});

describe("POST /api/v1/public/questions/[ref]/verify", () => {
  it("confirms once through the signed link, and answers 404 to anything else", async () => {
    await ask(fields());
    const row = await prisma.question.findFirstOrThrow();
    const ref = refOfQuestion(row.id);

    const first = await verify(ref);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ success: true, data: { status: "verified" } });
    expect(await (await verify(ref)).json()).toEqual({ success: true, data: { status: "already" } });
    expect(await prisma.question.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: "OPEN" });

    expect((await verify(`${ref.slice(0, -1)}${ref.endsWith("A") ? "B" : "A"}`)).status).toBe(404);
    expect((await verify("nonsense")).status).toBe(404);
    expect((await verify(ref, ip(), "https://evil.example")).status).toBe(403);
  });

  it("answers the same 404 for a deleted question as for a wrong link", async () => {
    await ask(fields());
    const row = await prisma.question.findFirstOrThrow();
    const ref = refOfQuestion(row.id);
    await prisma.question.delete({ where: { id: row.id } });
    const gone = await verify(ref);
    const wrong = await verify("nonsense");
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual(await wrong.json());
  });

  it("answers 429 after ten calls a minute from one client", async () => {
    const from = ip();
    for (let n = 0; n < 10; n += 1) expect((await verify("nonsense", from)).status).toBe(404);
    expect((await verify("nonsense", from)).status).toBe(429);
  });
});

describe("GET /api/v1/public/questions/[ref]/attachments/[attachmentId]", () => {
  it("serves the file as a download with safe headers, to the holder of the link only", async () => {
    await ask(fields(), { files: [{ name: "ใบสมัคร.png", bytes: PNG, type: "text/html" }] });
    const row = await prisma.question.findFirstOrThrow({ include: { attachments: true } });
    const ref = refOfQuestion(row.id);
    const file = row.attachments[0];

    const res = await download(ref, file.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-length")).toBe(String(PNG.length));
    expect(res.headers.get("content-disposition")).toBe(
      "attachment; filename=\"_______.png\"; filename*=UTF-8''%E0%B9%83%E0%B8%9A%E0%B8%AA%E0%B8%A1%E0%B8%B1%E0%B8%84%E0%B8%A3.png",
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);

    expect((await download("nonsense", file.id)).status).toBe(404);
    expect((await download(ref, "0b0f6f0e-0000-4000-8000-00000000dead")).status).toBe(404);
    expect((await download(ref, "not-a-uuid")).status).toBe(404);

    await ask(fields());
    const other = await prisma.question.findFirstOrThrow({ where: { id: { not: row.id } } });
    expect((await download(refOfQuestion(other.id), file.id)).status).toBe(404);
  });

  it("escapes ' ( ) in the encoded name and gives an ASCII fallback (RFC 5987)", async () => {
    await ask(fields(), { files: [{ name: "it's (draft).png", bytes: PNG }] });
    const row = await prisma.question.findFirstOrThrow({ include: { attachments: true } });
    const res = await download(refOfQuestion(row.id), row.attachments[0].id);
    expect(res.headers.get("content-disposition")).toBe("attachment; filename=\"it_s__draft_.png\"; filename*=UTF-8''it%27s%20%28draft%29.png");
  });
});
