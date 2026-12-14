/** RFC 5987 `filename*` value: encodeURIComponent leaves ' ( ) * as they are, and the RFC forbids them there. */
function rfc5987(name: string): string {
  return encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** The plain `filename` for clients that ignore `filename*`: ASCII letters, digits, dot, dash and underscore only. */
const asciiFallback = (name: string): string => name.replace(/[^A-Za-z0-9._-]/g, "_");

/**
 * The answer of every attachment download (spec 2 §9): always a download, with the type the server detected, never
 * cached, never sniffed. The caller has already decided that this person may have the file.
 */
export function fileDownloadResponse(file: { fileName: string; mimeType: string; size: number; stream: ReadableStream<Uint8Array> }): Response {
  return new Response(file.stream, {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.size),
      "Content-Disposition": `attachment; filename="${asciiFallback(file.fileName)}"; filename*=UTF-8''${rfc5987(file.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
