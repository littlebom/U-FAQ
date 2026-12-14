import { describe, expect, it } from "vitest";
import { MAX_FILE_BYTES } from "./constants";
import { checkUploads, detectAttachmentType, safeFileName } from "./file-type";

const bytes = (...values: number[]) => new Uint8Array([...values, 0, 0, 0, 0, 0, 0, 0, 0]);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const WEBP = bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50);
const PDF = bytes(0x25, 0x50, 0x44, 0x46, 0x2d);
const EXE = bytes(0x4d, 0x5a, 0x90, 0x00);

describe("detectAttachmentType", () => {
  it("knows the four types by their first bytes", () => {
    expect(detectAttachmentType(JPEG)).toEqual({ mime: "image/jpeg", ext: "jpg" });
    expect(detectAttachmentType(PNG)).toEqual({ mime: "image/png", ext: "png" });
    expect(detectAttachmentType(WEBP)).toEqual({ mime: "image/webp", ext: "webp" });
    expect(detectAttachmentType(PDF)).toEqual({ mime: "application/pdf", ext: "pdf" });
  });

  it("refuses everything else: another format, an empty file, a cut signature, a RIFF that is not WebP", () => {
    expect(detectAttachmentType(EXE)).toBeNull();
    expect(detectAttachmentType(new Uint8Array())).toBeNull();
    expect(detectAttachmentType(new Uint8Array([0x89, 0x50, 0x4e]))).toBeNull();
    expect(detectAttachmentType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45))).toBeNull();
    expect(detectAttachmentType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
  });
});

describe("safeFileName", () => {
  it("keeps a plain name and sets the extension the system detected", () => {
    expect(safeFileName("ใบสมัคร.PDF", "pdf")).toBe("ใบสมัคร.pdf");
    expect(safeFileName("photo.png", "jpg")).toBe("photo.jpg");
  });

  it("drops folders, control characters and characters a file system dislikes", () => {
    expect(safeFileName("../../etc/passwd", "pdf")).toBe("passwd.pdf");
    expect(safeFileName("C:\\Users\\me\\a<b>:c\"d|e?f*.png", "png")).toBe("abcdef.png");
    expect(safeFileName("a\u0000b\r\nc.pdf", "pdf")).toBe("abc.pdf");
    expect(safeFileName("...hidden", "png")).toBe("hidden.png");
  });

  it("drops bidi and C1 control characters, so a name cannot pretend to another extension", () => {
    expect(safeFileName("a\u202egpj.exe", "png")).toBe("agpj.png");
    expect(safeFileName("a\u0085b\u2066c.pdf", "pdf")).toBe("abc.pdf");
    expect(safeFileName("\u200e\u200f\u202a\u202b\u202c\u202d\u2067\u2068\u2069\u0080\u009fx.pdf", "pdf")).toBe("x.pdf");
  });

  it("answers a default for an empty name and cuts a long one to 150 characters", () => {
    expect(safeFileName("", "pdf")).toBe("file.pdf");
    expect(safeFileName("///", "pdf")).toBe("file.pdf");
    const long = safeFileName(`${"ก".repeat(300)}.pdf`, "pdf");
    expect(Array.from(long)).toHaveLength(150);
    expect(long.endsWith(".pdf")).toBe(true);
  });
});

describe("checkUploads", () => {
  it("answers each file with the detected type and a safe name", () => {
    expect(checkUploads([{ name: "a.png", bytes: PNG }, { name: "b.txt", bytes: PDF }])).toEqual([
      { fileName: "a.png", mimeType: "image/png", size: PNG.length, bytes: PNG },
      { fileName: "b.pdf", mimeType: "application/pdf", size: PDF.length, bytes: PDF },
    ]);
    expect(checkUploads([])).toEqual([]);
  });

  it("refuses the whole upload for one bad file, with a code the form can show", () => {
    expect(() => checkUploads([{ name: "a.png", bytes: PNG }, { name: "virus.png", bytes: EXE }])).toThrow(
      expect.objectContaining({ code: "FILE_TYPE", statusCode: 422 }),
    );
    expect(() => checkUploads([{ name: "big.pdf", bytes: new Uint8Array(MAX_FILE_BYTES + 1) }])).toThrow(
      expect.objectContaining({ code: "FILE_TOO_LARGE", statusCode: 422 }),
    );
    expect(() => checkUploads(Array.from({ length: 4 }, () => ({ name: "a.png", bytes: PNG })))).toThrow(
      expect.objectContaining({ code: "TOO_MANY_FILES", statusCode: 422 }),
    );
  });
});
