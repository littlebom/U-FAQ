import { describe, expect, it } from "vitest";
import { fileDownloadResponse } from "./download";

const stream = () => new Response(new Uint8Array([1, 2, 3])).body!;

describe("fileDownloadResponse (spec 2 §9)", () => {
  it("always answers a download that is never sniffed or cached", async () => {
    const res = fileDownloadResponse({ fileName: "ใบสมัคร.png", mimeType: "image/png", size: 3, stream: stream() });
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("content-length")).toBe("3");
    const fallback = "ใบสมัคร.png".replace(/[^A-Za-z0-9._-]/g, "_");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent("ใบสมัคร.png")}`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("encodes the characters RFC 5987 forbids and keeps quotes out of the plain name", () => {
    const header = fileDownloadResponse({ fileName: `it's "a" (b)*.pdf`, mimeType: "application/pdf", size: 1, stream: stream() }).headers.get("content-disposition")!;
    expect(header).toContain(`filename="it_s__a___b__.pdf"`);
    expect(header).toContain("filename*=UTF-8''it%27s%20%22a%22%20%28b%29%2A.pdf");
  });
});
