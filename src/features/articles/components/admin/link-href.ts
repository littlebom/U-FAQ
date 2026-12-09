/** A scheme such as `https:` or `javascript:`; `host:8080` is a host with a port, not a scheme. */
const SCHEME = /^([a-z][a-z0-9+.-]*):(?!\d)/i;
/** The schemes the server's sanitizer keeps (html.ts ALLOWED_URI). */
const KEPT_SCHEMES = new Set(["http", "https", "mailto"]);

/**
 * What staff typed in the link prompt, made into an address the server keeps. `www.example.org` becomes
 * `https://www.example.org` (the sanitizer would drop it as typed); a path (`/x`), an anchor (`#x`) and an http(s) or
 * mailto address stay as they are. Another scheme (`javascript:`, `data:`, ...) is not "fixed" into a web link: the
 * answer is null and the editor refuses it. An empty value is "".
 */
export function normalizeLinkHref(input: string): string | null {
  const href = input.trim();
  if (href === "") return "";
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  if (href.startsWith("#")) return href;
  const scheme = SCHEME.exec(href)?.[1];
  if (scheme) return KEPT_SCHEMES.has(scheme.toLowerCase()) ? href : null;
  return `https://${href.replace(/^\/\//, "")}`;
}
