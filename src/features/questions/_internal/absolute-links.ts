/**
 * Links in an answer that point into the site (`href="/th/a/…"`) work on the asker's page but not in an email: there
 * they become absolute with the app's URL. Takes sanitized HTML (attributes in double quotes); protocol-relative
 * (`//host`) and absolute links are left as written. With no app URL, nothing changes.
 */
export function absoluteLinks(html: string, appUrl: string): string {
  const base = appUrl.replace(/\/+$/, "");
  if (base === "") return html;
  return html.replace(/(<a\b[^>]*?\shref=")\/(?!\/)/g, `$1${base}/`);
}
