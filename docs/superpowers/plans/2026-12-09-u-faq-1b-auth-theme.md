# U-FAQ 1B: Auth and Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People can sign in to U-FAQ: Microsoft 365 for everyone, an email link for general users, and a password for script-made admin accounts. Signed-in people manage their account. Staff reach an access-checked `/admin` area. Every page wears the Liyon theme in Chula pink.

**Architecture:** better-auth 1.7.14 runs inside the Next.js app, with Prisma as its database adapter. Its tables join the existing schema, and the article author columns get foreign keys. One function, `requireRole`, authorizes every admin API, and the `/admin` layout checks the same rule. Email links go through the existing `send-email` queue. The Liyon CSS is synced from `/Users/jira/Liyon-Theme` by a script ported from U-Course-Builder (called SRC below). A U-FAQ-owned palette file overrides its colour tokens with Chula pink and is contrast-tested.

**Tech Stack:** Next.js 16.4.6, React 19.2.8, better-auth 1.7.14, Prisma 7.10, Tailwind 4 + Liyon CSS, next-themes 0.4, lucide-react, zod 4, Vitest 4, Playwright 1.61 (driving the installed Google Chrome).

**Spec:** `docs/superpowers/specs/2026-12-09-u-faq-1-foundation-design.md` (sections 4, 5, 9 "Theme", 10, 11, 14). Overview: `docs/superpowers/specs/2026-12-09-u-faq-overview.md`.

## Decisions this plan makes

These follow from the spec plus verified better-auth 1.7.14 behaviour. Each is stated once here, and the tasks rely on them.

1. **IDs and emails.** User, session, account and verification ids are Postgres UUIDs. better-auth is configured with `advanced.database.generateId: "uuid"`. Emails are stored lowercase.
2. **Staff rows are verified.** Every user row created by a person's authority (`admin:create` now, `/admin/users` in 1F) has `emailVerified = true`. better-auth 1.7.14 refuses to link a Microsoft account to an unverified local user. Worse, verifying an email link for an unverified user deletes all of that user's accounts and sessions.
3. **Microsoft accounts are trusted.** `account.accountLinking.trustedProviders = ["microsoft"]`. The tenant is fixed by `ENTRA_TENANT_ID`, so a Microsoft sign-in also marks the email verified. The email comes from the `email` claim, falling back to `preferred_username`.
4. **Email links are for USER only.** `sendMagicLink` skips STAFF and ADMIN addresses and inactive accounts. better-auth then still answers `{ status: true }`, so no one can tell which addresses belong to staff. If the queue is unreachable, it throws `EMAIL_UNAVAILABLE` (503) so the page can ask the person to retry (spec §10).
5. **Inactive accounts cannot sign in.** The `session.create.before` hook refuses with `ACCOUNT_DISABLED` (403). Revoking the existing sessions of a disabled account belongs to 1F, where accounts get disabled.
6. **Profile changes go through U-FAQ.** All three extra user fields (`role`, `isActive`, `locale`) are `input: false` in better-auth. Name and language change through `PATCH /api/v1/account`, which checks Origin and validates with zod.
7. **Account deletion uses better-auth's `deleteUser`.** No verification email is sent. The session must be under one day old (better-auth's default `freshAge`). The last active ADMIN cannot delete their own account. Articles keep existing, because their author columns are `ON DELETE SET NULL`.
8. **Rate limits are stored in the database.** better-auth's limiter uses `storage: "database"` (a `rate_limits` table), so it is shared by every web instance and survives a Redis outage. It is active only in production, which is better-auth's default.
9. **`requireRole` takes a list.** The signature is `requireRole(roles, requestHeaders?)`, not the spec's `requireRole(...roles)`. Route handlers pass `request.headers`, so the function works outside a Next request scope, which the db tests need. An empty list means "any signed-in active user".
10. **The logo is pending.** `BrandMark` renders the site name as a wordmark in a pink tile. When the owner supplies the Chula logo (SVG), only that component changes.
11. **Dark mode follows the OS.** `next-themes` puts `.dark` and `data-theme` on `<html>`, starting from `defaultTheme="system"`. No toggle is added in this plan.
12. **E2E uses the installed Chrome.** Playwright runs with `channel: "chrome"`, so no browser download is needed. The E2E web server runs on port 3011 with its own `distDir` (`.next-e2e`), so it never collides with a dev server on 3010.

## Global Constraints

- Node `>=22.0.0`. Install packages with the exact ranges given in each task. `better-auth` is pinned exactly (`1.7.14`, `--save-exact`), as in SRC.
- Never modify `/Users/jira/Liyon-Theme` or `/Users/jira/SoftwareDev/U-Course-Builder`. Generated files under `src/shared/styles/liyon/` are never edited by hand.
- Dev ports: PostgreSQL `5433`, Redis `6380`, Mailpit SMTP `1026`, Mailpit UI/API `8026`. Port 3000 on this machine belongs to another project: run U-FAQ's dev server for checks with `npx next dev -p 3010` and never stop the process on 3000. E2E uses 3011.
- Locales are exactly `th` and `en`; `th` is the default.
- Every table uses a UUID `id`; table and column names are snake_case via `@@map` / `@map`.
- Never run `prisma migrate dev` without `--create-only`. Review the generated SQL. Delete any `DROP INDEX "article_chunks_embedding_hnsw"` line. Apply with `npm run db:migrate`.
- Unit tests (`npm test`) touch no database, Redis, network or SMTP. Tests that need them are named `*.db.test.ts` and run only with `npm run test:db`.
- Tests import `describe`, `it`, `expect`, `vi` from `vitest` explicitly (no globals).
- `npm run test:db -- <file>` adds `<file>` as one more vitest filter, and vitest ORs filters, so it still runs every `*.db.test.ts`. That is fine: a step's "Expected" count for one file is the count for that file's tests within the run.
- Files under `src/shared` never import from `src/features`. Other code imports a feature only through its `index.ts` (client-safe) or `server.ts` (server-only).
- Never log an email address, password, token or magic-link URL.
- Every text colour pair in the Chula pink palette must reach 4.5:1 (the palette test enforces it).
- Commit after every task with the message given in its last step, ending with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Liyon theme and the Chula pink palette

**Files:**
- Create: `scripts/sync-liyon-theme.ts`, `scripts/sync-liyon-theme.test.ts`
- Create (generated by the script): `src/shared/styles/liyon/liyon-{palettes,base,glass,shell,compat,auth,admin,pages}.css`
- Create: `src/shared/styles/chula-pink.css`, `src/shared/styles/contrast.ts`, `src/shared/styles/contrast.test.ts`, `src/shared/styles/chula-pink.test.ts`
- Create: `src/shared/components/theme-provider.tsx`, `src/shared/lib/fonts.ts`
- Modify: `src/app/globals.css`, `src/app/[locale]/layout.tsx`, `vitest.config.mts`, `package.json`

**Interfaces:**
- Consumes: nothing new
- Produces: `npm run sync:liyon`. Tailwind colour utilities `brand`, `brand-light`, `brand-deep`, `brand-ink`, `on-brand`, `brand2`, `bg-base`, `bg-light`, `surface`, `soft`, `line`, `ink`, `ink-2`, `ink-muted` (e.g. `bg-brand-deep`, `text-ink-muted`). `ThemeProvider` from `@/shared/components/theme-provider`. `fontVariables: string` from `@/shared/lib/fonts`. `contrastRatio(a, b)`, `readCustomProperties(css, selector)` from `@/shared/styles/contrast`.

- [ ] **Step 1: Install next-themes**

```bash
npm install next-themes@^0.4.6
```

- [ ] **Step 2: Port the sync script and its test**

Copy SRC's test verbatim, then change only the first line's import path if needed (it is `./sync-liyon-theme` in both projects):

```bash
cp /Users/jira/SoftwareDev/U-Course-Builder/scripts/sync-liyon-theme.test.ts scripts/sync-liyon-theme.test.ts
```

Copy SRC's script verbatim too, then make exactly three edits. The functions and their bodies stay as in SRC, because the copied test checks them:

```bash
cp /Users/jira/SoftwareDev/U-Course-Builder/scripts/sync-liyon-theme.ts scripts/sync-liyon-theme.ts
```

1. Replace the `LIYON_FILES` array with only the files U-FAQ uses (spec §9 Theme):

```ts
/** Only the files U-FAQ uses (spec §9 Theme). Add a file here when a later plan needs its classes. */
export const LIYON_FILES = [
  "liyon-palettes.css",
  "liyon-base.css",
  "liyon-glass.css",
  "liyon-shell.css",
  "liyon-compat.css",
  "liyon-auth.css",
  "liyon-admin.css",
  "liyon-pages.css",
] as const;
```

2. Rewrite the file's header comment in English, and change transform 2's reason to: "next-themes puts .dark / data-theme on <html> instead". Keep transforms 1, 3 and 4 as they are.
3. Translate the three user-facing strings in `main()` (the GENERATED header, the collision error, the success line) to English. Keep their meaning and their `${...}` values.

Change nothing else.

In `vitest.config.mts`, add the scripts folder to `include`:

```ts
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
```

In `package.json` `scripts`, add after `"mail:test"`:

```json
    "sync:liyon": "tsx scripts/sync-liyon-theme.ts",
```

- [ ] **Step 3: Run the sync test, then the sync**

Run: `npx vitest run scripts/sync-liyon-theme.test.ts`
Expected: PASS, every test in SRC's test file.

Run: `npm run sync:liyon`
Expected: `synced 8 files → …/src/shared/styles/liyon (… class names, no collisions)`, and the 8 files exist.

- [ ] **Step 4: Write the failing contrast tests**

`src/shared/styles/contrast.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { contrastRatio, readCustomProperties } from "./contrast";

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for a colour on itself", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#DA5F8E", "#DA5F8E")).toBeCloseTo(1, 5);
  });

  it("is symmetric and accepts #RGB", () => {
    expect(contrastRatio("#fff", "#DA5F8E")).toBeCloseTo(contrastRatio("#DA5F8E", "#FFFFFF"), 5);
  });

  it("matches the known value for Chula pink on white (3.50)", () => {
    expect(contrastRatio("#DA5F8E", "#FFFFFF")).toBeCloseTo(3.5, 1);
  });

  it("rejects anything but a hex colour", () => {
    expect(() => contrastRatio("rgba(0,0,0,.5)", "#FFFFFF")).toThrow(/hex/);
  });
});

describe("readCustomProperties", () => {
  const css = `/* a comment { } */
[data-x]{ --a:#111111; --b: linear-gradient(90deg, rgba(1,2,3,.5) 0%, #fff 100%); }
[data-x].dark,
[data-x][data-theme="dark"]{ --a:#EEEEEE; }`;

  it("reads the custom properties of the block whose selector list matches", () => {
    expect(readCustomProperties(css, "[data-x]")).toEqual({
      "--a": "#111111",
      "--b": "linear-gradient(90deg, rgba(1,2,3,.5) 0%, #fff 100%)",
    });
    expect(readCustomProperties(css, '[data-x].dark,[data-x][data-theme="dark"]')).toEqual({ "--a": "#EEEEEE" });
  });

  it("throws when no block has that selector", () => {
    expect(() => readCustomProperties(css, ".nope")).toThrow(/\.nope/);
  });
});
```

`src/shared/styles/chula-pink.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, readCustomProperties } from "./contrast";

const css = readFileSync(join(import.meta.dirname, "chula-pink.css"), "utf8");
const LIGHT = '[data-palette="chula-pink"]';
const DARK = '[data-palette="chula-pink"].dark,[data-palette="chula-pink"][data-theme="dark"]';
const modes = { light: readCustomProperties(css, LIGHT), dark: readCustomProperties(css, DARK) };

/** Text colours, and the surfaces text sits on: every pair must reach WCAG AA for normal text. */
const TEXT = ["--text", "--text-2", "--text-muted", "--brand-ink", "--brand2"];
const SURFACES = ["--bg-base", "--bg-light", "--isl-surface"];

describe("chula-pink palette", () => {
  it("uses the official Chula pink #DA5F8E as --brand in both modes", () => {
    expect(modes.light["--brand"]).toBe("#DA5F8E");
    expect(modes.dark["--brand"]).toBe("#DA5F8E");
  });

  for (const [mode, tokens] of Object.entries(modes)) {
    it(`${mode}: every text colour reaches 4.5:1 on every surface`, () => {
      const failures: string[] = [];
      for (const fg of TEXT) {
        for (const bg of SURFACES) {
          const ratio = contrastRatio(tokens[fg], tokens[bg]);
          if (ratio < 4.5) failures.push(`${fg} on ${bg} = ${ratio.toFixed(2)}`);
        }
      }
      expect(failures).toEqual([]);
    });

    it(`${mode}: button text (--on-brand) reaches 4.5:1 on --brand-deep`, () => {
      expect(contrastRatio(tokens["--on-brand"], tokens["--brand-deep"])).toBeGreaterThanOrEqual(4.5);
    });

    it(`${mode}: --brand reaches 3:1 as a graphic on the page and on cards`, () => {
      expect(contrastRatio(tokens["--brand"], tokens["--bg-base"])).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(tokens["--brand"], tokens["--isl-surface"])).toBeGreaterThanOrEqual(3);
    });
  }

  it("declares every light token again for dark mode (a light-only token would leak into dark mode)", () => {
    const missing = Object.keys(modes.light).filter((name) => !(name in modes.dark));
    expect(missing).toEqual([]);
  });
});
```

Run: `npx vitest run src/shared/styles`
Expected: FAIL. `./contrast` and `chula-pink.css` do not exist yet.

- [ ] **Step 5: Write `contrast.ts` and the palette**

`src/shared/styles/contrast.ts`:

```ts
/** WCAG 2.x contrast for hex colours, and a reader for the custom properties of one CSS rule. Used by the palette tests. */

function channels(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`not a hex colour: ${hex}`);
  const digits = m[1].length === 3 ? [...m[1]].map((d) => d + d).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const normalizeSelector = (selector: string) =>
  selector
    .split(",")
    .map((part) => part.trim())
    .join(",");

/** The `--*` declarations of the rule whose selector list equals `selector` (whitespace around commas ignored). */
export function readCustomProperties(css: string, selector: string): Record<string, string> {
  const wanted = normalizeSelector(selector);
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const match of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (normalizeSelector(match[1]) !== wanted) continue;
    const props: Record<string, string> = {};
    for (const declaration of match[2].split(";")) {
      const colon = declaration.indexOf(":");
      const name = declaration.slice(0, colon).trim();
      if (colon < 0 || !name.startsWith("--")) continue;
      props[name] = declaration.slice(colon + 1).trim();
    }
    return props;
  }
  throw new Error(`no rule with selector ${selector}`);
}
```

`src/shared/styles/chula-pink.css`:

```css
/* U-FAQ · Chula pink palette (data-palette="chula-pink") — U-FAQ's own file, NOT synced from Liyon-Theme.
   Load it right after liyon-palettes.css: the light selector has the same specificity as Liyon's, and the dark
   selectors are higher, so this file wins either way. Every token set for light is set again for dark (tested).
   Brand: Chula pink #DA5F8E. White text on it is only 3.50:1, so text and text-bearing buttons use --brand-deep /
   --brand-ink (spec §9 Theme). Every text pair passes 4.5:1, see chula-pink.test.ts. */
[data-palette="chula-pink"]{
  --bg-base:#F9EDF2; --bg-light:#FDF7FA; --bg-deep:#F1D9E3;
  --edge-grad:linear-gradient(135deg, rgba(46,83,207,.55) 0%, rgba(232,131,169,.64) 20%, rgba(218,95,142,.68) 60%, rgba(191,44,100,.72) 100%);
  --edge-grad-h:linear-gradient(90deg, rgba(46,83,207,.55) 0%, rgba(232,131,169,.64) 20%, rgba(218,95,142,.68) 60%, rgba(191,44,100,.72) 100%);
  --text:#0F172A; --text-2:#3A4459; --text-muted:#5F6B85;
  --brand:#DA5F8E; --brand-light:#E883A9; --brand-deep:#BF2C64; --brand-ink:#A62657;
  --brand-glow:rgba(218,95,142,.26);
  --brand2:#2E53CF; --brand2-light:#4E73F8;
  --brand2-glow:rgba(46,83,207,.18); --brand2-glow-bg:rgba(46,83,207,.07);
  --on-brand:#FFFFFF;
  --rose:#FBE3EC;
  --glass-hover:rgba(252,233,241,.92);
  --shadow:0 16px 38px -18px rgba(15,23,42,.22), 0 4px 12px -4px rgba(191,44,100,.08);
  --shadow-btn:0 10px 24px -10px rgba(191,44,100,.48);
  --isl-page:#F7F1F4;
  --isl-page-glow:radial-gradient(700px 420px at 0% 0%, rgba(218,95,142,.08), transparent 70%), radial-gradient(800px 480px at 100% 0%, rgba(46,83,207,.06), transparent 70%);
  --isl-page-solo:linear-gradient(135deg,#FBF1F5 0%,#F6E7EE 55%,#EEF1FA 100%);
  --isl-surface:#FFFFFF; --isl-soft:#F8F1F4; --isl-soft-2:#FBF7F9; --isl-float:#FFFFFF;
  --isl-line:#EDE1E7; --isl-line-2:#F4ECF0;
  --isl-ink-panel:linear-gradient(135deg,#BF2C64,#8E1F4A);
  --shadow-pri:inset 0 1px 0 rgba(255,255,255,.18), 0 8px 18px -10px rgba(191,44,100,.8);
  --shadow-float:0 18px 48px rgba(191,44,100,.08);
  --ring-focus:0 0 0 3px rgba(218,95,142,.22);
  --heat-0:#F3E8ED; --heat-1:#F3C6D7; --heat-2:#E893B3; --heat-3:#DA5F8E; --heat-4:#A62657;
}

[data-palette="chula-pink"].dark,
[data-palette="chula-pink"][data-theme="dark"]{
  --bg-base:#170D13; --bg-light:#20121B; --bg-deep:#0E070B;
  --edge-grad:linear-gradient(135deg, rgba(104,136,255,.55) 0%, rgba(240,141,179,.66) 20%, rgba(218,95,142,.68) 60%, rgba(184,51,106,.72) 100%);
  --edge-grad-h:linear-gradient(90deg, rgba(104,136,255,.55) 0%, rgba(240,141,179,.66) 20%, rgba(218,95,142,.68) 60%, rgba(184,51,106,.72) 100%);
  --text:#F6F8FF; --text-2:#D9C9D2; --text-muted:#A898A3;
  --brand:#DA5F8E; --brand-light:#F08DB3; --brand-deep:#B8336A; --brand-ink:#F5A8C6;
  --brand-glow:rgba(218,95,142,.34);
  --brand2:#8FA6FF; --brand2-light:#ADC0FF;
  --brand2-glow:rgba(104,136,255,.24); --brand2-glow-bg:rgba(104,136,255,.10);
  --on-brand:#FFFFFF;
  --rose:rgba(218,95,142,.22);
  --glass-hover:rgba(218,95,142,.20);
  --shadow:0 18px 42px -16px rgba(0,0,0,.68);
  --shadow-btn:0 12px 28px -10px rgba(184,51,106,.58);
  --isl-page:#170D13;
  --isl-page-glow:none;
  --isl-page-solo:#170D13;
  --isl-surface:#2A1822; --isl-soft:rgba(255,255,255,.06); --isl-soft-2:rgba(255,255,255,.03); --isl-float:#36202C;
  --isl-line:rgba(255,255,255,.12); --isl-line-2:rgba(255,255,255,.07);
  --isl-ink-panel:linear-gradient(135deg,#B8336A,#7A1B40);
  --shadow-pri:inset 0 1px 0 rgba(255,255,255,.14), 0 8px 18px -10px rgba(218,95,142,.9);
  --shadow-float:0 18px 42px -16px rgba(0,0,0,.68);
  --ring-focus:0 0 0 3px rgba(240,141,179,.30);
  --heat-0:rgba(255,255,255,.10); --heat-1:#5A2A40; --heat-2:#8E3A60; --heat-3:#DA5F8E; --heat-4:#F5A8C6;
}
```

Run: `npx vitest run src/shared/styles`
Expected: PASS, 6 contrast tests and 8 palette tests.

- [ ] **Step 6: Wire the CSS, fonts and theme provider**

Replace `src/app/globals.css`:

```css
/* Layer order: Liyon sits after Tailwind's base (it wins over preflight) and before utilities (h-4 w-4 still win over
   liyon-base's :where(svg){width:1em}). The order is fixed by its first declaration, so this line comes first. */
@layer theme, base, liyon, components, utilities;

@import "tailwindcss";

/* Liyon Theme (generated — scripts/sync-liyon-theme.ts). palettes first, then U-FAQ's Chula pink overrides, then the rest. */
@import "../shared/styles/liyon/liyon-palettes.css" layer(liyon);
@import "../shared/styles/chula-pink.css" layer(liyon);
@import "../shared/styles/liyon/liyon-base.css" layer(liyon);
@import "../shared/styles/liyon/liyon-glass.css" layer(liyon);
@import "../shared/styles/liyon/liyon-shell.css" layer(liyon);
@import "../shared/styles/liyon/liyon-compat.css" layer(liyon);
@import "../shared/styles/liyon/liyon-auth.css" layer(liyon);
@import "../shared/styles/liyon/liyon-admin.css" layer(liyon);
@import "../shared/styles/liyon/liyon-pages.css" layer(liyon);

@custom-variant dark (&:is(.dark *));

@theme inline {
  /* Thai first: most content is Thai and Sarabun has the full Thai weights; Latin falls through to Inter */
  --font-sans: var(--font-sarabun), var(--font-inter), ui-sans-serif, system-ui, sans-serif;
  --color-brand: var(--brand);
  --color-brand-light: var(--brand-light);
  --color-brand-deep: var(--brand-deep);
  --color-brand-ink: var(--brand-ink);
  --color-on-brand: var(--on-brand);
  --color-brand2: var(--brand2);
  --color-bg-base: var(--bg-base);
  --color-bg-light: var(--bg-light);
  --color-surface: var(--isl-surface);
  --color-soft: var(--isl-soft);
  --color-line: var(--isl-line);
  --color-ink: var(--text);
  --color-ink-2: var(--text-2);
  --color-ink-muted: var(--text-muted);
}
```

`src/shared/lib/fonts.ts`:

```ts
import { Inter, Sarabun } from "next/font/google";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const sarabun = Sarabun({
  variable: "--font-sarabun",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

/** Class names that define --font-inter and --font-sarabun: put them on <body> of every root layout. */
export const fontVariables = `${inter.variable} ${sarabun.variable}`;
```

`src/shared/components/theme-provider.tsx`:

```tsx
"use client";

import type { ReactNode } from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

/** Light / dark follows the OS. next-themes sets both `.dark` and `data-theme` on <html>, which Liyon reads. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider attribute={["class", "data-theme"]} defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  );
}
```

In `src/app/[locale]/layout.tsx`:
- Remove the `next/font/google` import and the `inter` / `sarabun` constants.
- Add the imports `import { fontVariables } from "@/shared/lib/fonts";` and `import { ThemeProvider } from "@/shared/components/theme-provider";`.
- Replace the returned JSX with:

```tsx
    <html lang={locale} data-palette="chula-pink" suppressHydrationWarning>
      <body className={`${fontVariables} font-sans antialiased`}>
        <ThemeProvider>
          <I18nProvider locale={locale}>{children}</I18nProvider>
        </ThemeProvider>
      </body>
    </html>
```

`suppressHydrationWarning` is required: next-themes changes `class` on `<html>` before React hydrates.

- [ ] **Step 7: Verify**

Run: `npm run check`
Expected: type-check and lint clean. Unit tests: the 48 from 1A plus the sync, contrast (6) and palette (8) tests all pass. Note the total; later tasks add to it.

Start a dev server: `npx next dev -p 3010` (in the background). Then:

```bash
curl -s http://localhost:3010/th | grep -o 'data-palette="chula-pink"'
CSS=$(curl -s http://localhost:3010/th | grep -o '/_next/static/[^"]*\.css' | head -1); curl -s "http://localhost:3010$CSS" | grep -c 'DA5F8E'
```

Expected: the first command prints `data-palette="chula-pink"`. The second prints a count of at least 1.

Stop the dev server.

- [ ] **Step 8: Commit**

```bash
git add scripts/sync-liyon-theme.ts scripts/sync-liyon-theme.test.ts src/shared/styles src/shared/components/theme-provider.tsx src/shared/lib/fonts.ts src/app/globals.css "src/app/[locale]/layout.tsx" vitest.config.mts package.json package-lock.json
git commit -m "feat(theme): Liyon theme with the Chula pink palette"
```

---

### Task 2: Auth tables and author foreign keys

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_auth/migration.sql` (generated, then reviewed)
- Test: `tests/db/auth-schema.db.test.ts`

**Interfaces:**
- Consumes: the 1A schema
- Produces: Prisma models `User`, `Session`, `Account`, `Verification`, `RateLimit` and enum `Role { USER STAFF ADMIN }`. Tables `users`, `sessions`, `accounts`, `verifications`, `rate_limits`. `Article.createdBy` / `ArticleTranslation.updatedBy` relations with `ON DELETE SET NULL`. Field names are better-auth's defaults; they are part of better-auth's contract and must not be renamed.

- [ ] **Step 1: Write the failing db test**

`tests/db/auth-schema.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/infra/prisma";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "users", "sessions", "accounts", "verifications", "rate_limits", "articles", "article_translations" CASCADE',
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createUser(email: string) {
  return prisma.user.create({ data: { email, name: "Somchai" } });
}

describe("auth tables", () => {
  it("gives a new user the USER role, active, Thai, unverified, and a UUID id", async () => {
    const user = await createUser("somchai@example.com");
    expect(user).toMatchObject({ role: "USER", isActive: true, locale: "th", emailVerified: false });
    expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("refuses a second user with the same email", async () => {
    await createUser("dup@example.com");
    await expect(createUser("dup@example.com")).rejects.toMatchObject({ code: "P2002" });
  });

  it("deletes a user's sessions and accounts with the user", async () => {
    const user = await createUser("gone@example.com");
    await prisma.session.create({
      data: { userId: user.id, token: "t-1", expiresAt: new Date(Date.now() + 60_000) },
    });
    await prisma.account.create({ data: { userId: user.id, providerId: "credential", accountId: user.id } });

    await prisma.user.delete({ where: { id: user.id } });

    expect(await prisma.session.count()).toBe(0);
    expect(await prisma.account.count()).toBe(0);
  });

  it("keeps articles and translations when their author is deleted, with the author set to null", async () => {
    const user = await createUser("author@example.com");
    const article = await prisma.article.create({ data: { type: "FAQ", createdById: user.id } });
    await prisma.articleTranslation.create({
      data: { articleId: article.id, locale: "th", title: "t", slug: `s-${article.id}`, content: "<p>t</p>", updatedById: user.id },
    });

    await prisma.user.delete({ where: { id: user.id } });

    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).createdById).toBeNull();
    const translation = await prisma.articleTranslation.findFirstOrThrow({ where: { articleId: article.id } });
    expect(translation.updatedById).toBeNull();
  });

  it("refuses an article whose author does not exist", async () => {
    await expect(
      prisma.article.create({ data: { type: "FAQ", createdById: "00000000-0000-4000-8000-000000000000" } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("has a unique rate-limit key", async () => {
    await prisma.rateLimit.create({ data: { key: "1.2.3.4/sign-in", count: 1, lastRequest: BigInt(Date.now()) } });
    await expect(
      prisma.rateLimit.create({ data: { key: "1.2.3.4/sign-in", count: 1, lastRequest: BigInt(Date.now()) } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
});
```

Run: `npm run test:db -- tests/db/auth-schema.db.test.ts`
Expected: FAIL at type level or runtime: `prisma.user` does not exist.

- [ ] **Step 2: Add the models to `prisma/schema.prisma`**

Change the first line comment to `// U-FAQ — content and auth schema.`

Add after the `AiFeature` enum:

```prisma
enum Role {
  USER
  STAFF
  ADMIN
}
```

Add at the end of the file:

```prisma
// ── better-auth 1.7.14 ──────────────────────────────────────────────────────────────────────────────────────
// Field names are better-auth's defaults and part of its contract: do not rename them. Ids are generated by Postgres
// (better-auth runs with advanced.database.generateId = "uuid"). better-auth checks this schema at runtime: any extra
// column on these models must be optional or have a default.

model User {
  id            String   @id @default(uuid()) @db.Uuid
  name          String   @db.VarChar(255)
  email         String   @unique @db.VarChar(320) // always lowercase
  emailVerified Boolean  @default(false) @map("email_verified")
  image         String?  @db.Text
  role          Role     @default(USER)
  isActive      Boolean  @default(true) @map("is_active")
  locale        Locale   @default(th)
  createdAt     DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt     DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  sessions            Session[]
  accounts            Account[]
  articlesCreated     Article[]            @relation("ArticleCreatedBy")
  translationsUpdated ArticleTranslation[] @relation("TranslationUpdatedBy")

  @@index([role, isActive])
  @@map("users")
}

model Session {
  id        String   @id @default(uuid()) @db.Uuid
  token     String   @unique @db.VarChar(255)
  expiresAt DateTime @map("expires_at") @db.Timestamptz()
  ipAddress String?  @map("ip_address") @db.VarChar(64)
  userAgent String?  @map("user_agent") @db.Text
  userId    String   @map("user_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("sessions")
}

model Account {
  id                    String    @id @default(uuid()) @db.Uuid
  accountId             String    @map("account_id") @db.VarChar(255)
  providerId            String    @map("provider_id") @db.VarChar(64)
  userId                String    @map("user_id") @db.Uuid
  accessToken           String?   @map("access_token") @db.Text
  refreshToken          String?   @map("refresh_token") @db.Text
  idToken               String?   @map("id_token") @db.Text
  accessTokenExpiresAt  DateTime? @map("access_token_expires_at") @db.Timestamptz()
  refreshTokenExpiresAt DateTime? @map("refresh_token_expires_at") @db.Timestamptz()
  scope                 String?   @db.Text
  password              String?   @db.Text // scrypt hash, credential accounts only
  createdAt             DateTime  @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt             DateTime  @updatedAt @map("updated_at") @db.Timestamptz()

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([providerId, accountId])
  @@index([userId])
  @@map("accounts")
}

model Verification {
  id         String   @id @default(uuid()) @db.Uuid
  identifier String   @db.VarChar(255)
  value      String   @db.Text
  expiresAt  DateTime @map("expires_at") @db.Timestamptz()
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz()
  updatedAt  DateTime @updatedAt @map("updated_at") @db.Timestamptz()

  @@index([identifier])
  @@map("verifications")
}

// better-auth's rate limiter (rateLimit.storage = "database"): shared by every web instance.
model RateLimit {
  id          String @id @default(uuid()) @db.Uuid
  key         String @unique @db.VarChar(255)
  count       Int
  lastRequest BigInt @map("last_request") // epoch milliseconds

  @@map("rate_limits")
}
```

In `model Article`, replace the two lines

```prisma
  // A better-auth user id. The foreign key is added in plan 1B.
  createdById      String?     @map("created_by_id")
```

with

```prisma
  createdById      String?     @map("created_by_id") @db.Uuid
```

and add to its relation fields (next to `category`):

```prisma
  createdBy User? @relation("ArticleCreatedBy", fields: [createdById], references: [id], onDelete: SetNull)
```

In `model ArticleTranslation`, replace

```prisma
  // A better-auth user id. The foreign key is added in plan 1B.
  updatedById String?       @map("updated_by_id")
```

with

```prisma
  updatedById String?       @map("updated_by_id") @db.Uuid
```

and add next to `article`:

```prisma
  updatedBy User? @relation("TranslationUpdatedBy", fields: [updatedById], references: [id], onDelete: SetNull)
```

- [ ] **Step 3: Generate and review the migration**

```bash
npx prisma migrate dev --name auth --create-only
```

Read the generated `prisma/migrations/<timestamp>_auth/migration.sql`. It must contain:
- `CREATE TYPE "Role" AS ENUM ('USER', 'STAFF', 'ADMIN');`
- `CREATE TABLE` for `users`, `sessions`, `accounts`, `verifications` and `rate_limits`, with their unique and other indexes;
- `ALTER TABLE "articles"` and `ALTER TABLE "article_translations"`, changing `created_by_id` / `updated_by_id` to `UUID`;
- the two foreign keys `ON DELETE SET NULL ON UPDATE CASCADE`, plus the session/account foreign keys `ON DELETE CASCADE`.

Delete any line `DROP INDEX "article_chunks_embedding_hnsw";`. If Prisma wrote the type change as a `DROP COLUMN` + `ADD COLUMN` pair instead of `SET DATA TYPE`, keep it: both columns are empty in every database so far. Do not change anything else.

```bash
npm run db:migrate
```

Expected: `All migrations have been successfully applied.`

- [ ] **Step 4: Run the db tests**

Run: `npm run test:db`
Expected: PASS. 1A had 10 db tests; this task adds 6, so 16 pass. The test script applies the migration to `ufaq_test` first.

Run: `npm run check`
Expected: clean; the unit-test total is unchanged from Task 1.

- [ ] **Step 5: Commit**

```bash
git add prisma tests/db/auth-schema.db.test.ts
git commit -m "feat(db): better-auth tables and article author foreign keys"
```

---

### Task 3: better-auth server: sign-in, email links and account deletion

**Files:**
- Create: `src/features/auth/_internal/auth-env.ts`, `auth-env.test.ts`
- Create: `src/features/auth/_internal/policies.ts`, `policies.test.ts`
- Create: `src/features/auth/_internal/magic-link-mail.ts`
- Create: `src/features/auth/_internal/auth.ts`
- Create: `src/features/auth/server.ts`
- Create: `src/app/api/auth/[...all]/route.ts`
- Create: `src/shared/lib/i18n/messages/email.ts`
- Modify: `src/shared/lib/email/templates.ts`, `templates.test.ts`, `src/shared/lib/i18n/messages.ts`, `src/shared/lib/i18n/messages/core.ts`
- Modify: `src/instrumentation.ts`, `.env.example`, `tests/db/env.ts`, `docker-compose.yml`, `Dockerfile`
- Create: `tests/db/auth-helpers.ts`, `tests/db/auth.db.test.ts`

**Interfaces:**
- Consumes: `prisma`, `enqueueEmail`, `QueueUnavailableError`, `logger`, `translate`, `asLocale` (1A); the Task 2 models
- Produces:
  - `auth` (the better-auth instance) and `type AuthSession` from `@/features/auth/server`.
  - `readAuthEnv(env): AuthEnv` and `validateAuthEnv(env?)` from `@/features/auth/server`.
  - `isMicrosoftEnabled(): boolean` from `@/features/auth/server`.
  - The HTTP endpoints under `/api/auth/*`: `POST /sign-in/magic-link`, `GET /magic-link/verify`, `POST /sign-in/email`, `POST /sign-in/social`, `GET /callback/microsoft`, `POST /sign-out`, `GET /get-session`, `POST /delete-user`.
  - Email template `"magic-link"` with vars `{ siteName: string; url: string; minutes: number }`.
  - `magicLinkAllowed`, `localeFromCallbackURL`, `mapMicrosoftProfile`, `wouldRemoveLastAdmin` from `policies.ts`. These are internal; 1F's user management imports `wouldRemoveLastAdmin` through `server.ts`.

- [ ] **Step 1: Install better-auth**

```bash
npm install better-auth@1.7.14 --save-exact
```

Confirm `package.json` has `"better-auth": "1.7.14"` with no caret.

- [ ] **Step 2: Write the failing unit tests**

`src/features/auth/_internal/auth-env.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { readAuthEnv } from "./auth-env";

const base = { BETTER_AUTH_SECRET: "x".repeat(32), APP_URL: "http://localhost:3000" };

describe("readAuthEnv", () => {
  it("reads the secret and URL, with Microsoft off when no ENTRA_* is set", () => {
    expect(readAuthEnv(base)).toEqual({ secret: "x".repeat(32), appUrl: "http://localhost:3000", entra: null });
  });

  it("treats empty ENTRA_* values as unset", () => {
    expect(readAuthEnv({ ...base, ENTRA_TENANT_ID: "", ENTRA_CLIENT_ID: "", ENTRA_CLIENT_SECRET: "" }).entra).toBeNull();
  });

  it("turns Microsoft on when all three ENTRA_* values are set", () => {
    const env = { ...base, ENTRA_TENANT_ID: "tenant", ENTRA_CLIENT_ID: "client", ENTRA_CLIENT_SECRET: "secret" };
    expect(readAuthEnv(env).entra).toEqual({ tenantId: "tenant", clientId: "client", clientSecret: "secret" });
  });

  it("refuses a partial ENTRA_* set", () => {
    expect(() => readAuthEnv({ ...base, ENTRA_TENANT_ID: "tenant" })).toThrow(/ENTRA_.*together/);
  });

  it("refuses a secret shorter than 32 characters and names every problem", () => {
    expect(() => readAuthEnv({ BETTER_AUTH_SECRET: "short", APP_URL: "nope" })).toThrow(/BETTER_AUTH_SECRET.*APP_URL/);
  });
});
```

`src/features/auth/_internal/policies.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { localeFromCallbackURL, magicLinkAllowed, mapMicrosoftProfile, wouldRemoveLastAdmin } from "./policies";

describe("magicLinkAllowed", () => {
  it("allows an unknown address (it becomes a new USER) and an active USER", () => {
    expect(magicLinkAllowed(null)).toBe(true);
    expect(magicLinkAllowed({ role: "USER", isActive: true })).toBe(true);
  });

  it("refuses staff, admins and inactive accounts", () => {
    expect(magicLinkAllowed({ role: "STAFF", isActive: true })).toBe(false);
    expect(magicLinkAllowed({ role: "ADMIN", isActive: true })).toBe(false);
    expect(magicLinkAllowed({ role: "USER", isActive: false })).toBe(false);
  });
});

describe("localeFromCallbackURL", () => {
  const link = (callbackURL: string) =>
    `http://localhost:3000/api/auth/magic-link/verify?token=abc&callbackURL=${encodeURIComponent(callbackURL)}`;

  it("takes the locale from the first segment of the callback path", () => {
    expect(localeFromCallbackURL(link("/en/account"))).toBe("en");
    expect(localeFromCallbackURL(link("/th"))).toBe("th");
  });

  it("falls back to Thai for an absolute callback, an unknown segment, or no callback", () => {
    expect(localeFromCallbackURL(link("http://localhost:3000/en/account"))).toBe("en");
    expect(localeFromCallbackURL(link("/admin"))).toBe("th");
    expect(localeFromCallbackURL("http://localhost:3000/api/auth/magic-link/verify?token=abc")).toBe("th");
    expect(localeFromCallbackURL("not a url")).toBe("th");
  });
});

describe("mapMicrosoftProfile", () => {
  it("uses the email claim, lowercased, and marks it verified (the tenant is fixed)", () => {
    expect(mapMicrosoftProfile({ email: "Somchai.S@Chula.ac.th" })).toEqual({ email: "somchai.s@chula.ac.th", emailVerified: true });
  });

  it("falls back to preferred_username when there is no email claim", () => {
    expect(mapMicrosoftProfile({ preferred_username: "Staff@Chula.ac.th" })).toEqual({ email: "staff@chula.ac.th", emailVerified: true });
  });

  it("returns nothing when neither claim is present (better-auth then reports the missing email)", () => {
    expect(mapMicrosoftProfile({})).toEqual({});
  });
});

describe("wouldRemoveLastAdmin", () => {
  it("is true only for the one remaining active ADMIN", () => {
    expect(wouldRemoveLastAdmin({ role: "ADMIN", isActive: true, activeAdminCount: 1 })).toBe(true);
    expect(wouldRemoveLastAdmin({ role: "ADMIN", isActive: true, activeAdminCount: 2 })).toBe(false);
    expect(wouldRemoveLastAdmin({ role: "ADMIN", isActive: false, activeAdminCount: 1 })).toBe(false);
    expect(wouldRemoveLastAdmin({ role: "STAFF", isActive: true, activeAdminCount: 1 })).toBe(false);
  });
});
```

Add to `src/shared/lib/email/templates.test.ts`, inside its existing `describe`:

```ts
  it("renders the magic-link email with an escaped button link and the URL in the text part", () => {
    const url = "http://localhost:3000/api/auth/magic-link/verify?token=a&callbackURL=%2Fen%2Faccount";
    const email = renderEmail({ template: "magic-link", vars: { siteName: "U-FAQ", url, minutes: 15 } }, "en");
    expect(email.subject).toBe("Your sign-in link for U-FAQ");
    expect(email.html).toContain(`href="${url.replace("&", "&amp;")}"`);
    expect(email.html).toContain("15 minutes");
    expect(email.text).toContain(url);
  });

  it("renders the magic-link email in Thai", () => {
    const email = renderEmail({ template: "magic-link", vars: { siteName: "U-FAQ", url: "http://x/y", minutes: 15 } }, "th");
    expect(email.subject).toBe("ลิงก์เข้าสู่ระบบ U-FAQ");
    expect(email.text).toContain("15 นาที");
  });
```

If the existing file's `describe` has another name, put the two tests in it anyway; do not create a second file.

Run: `npx vitest run src/features/auth src/shared/lib/email/templates.test.ts`
Expected: FAIL. The modules and the template do not exist yet.

- [ ] **Step 3: Write `auth-env.ts` and `policies.ts`**

`src/features/auth/_internal/auth-env.ts`:

```ts
import { z } from "zod";

export interface EntraConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
}

export interface AuthEnv {
  secret: string;
  appUrl: string;
  /** null = the Microsoft 365 button is off */
  entra: EntraConfig | null;
}

const optional = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() ? value.trim() : undefined));

const schema = z.object({
  BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
  APP_URL: z.url(),
  ENTRA_TENANT_ID: optional,
  ENTRA_CLIENT_ID: optional,
  ENTRA_CLIENT_SECRET: optional,
});

/** Auth settings from the environment. Throws one error naming every problem. */
export function readAuthEnv(env: Record<string, string | undefined>): AuthEnv {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid auth environment: ${problems.join("; ")}`);
  }
  const { BETTER_AUTH_SECRET, APP_URL, ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET } = parsed.data;
  const entraValues = [ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET];
  const setCount = entraValues.filter(Boolean).length;
  if (setCount > 0 && setCount < 3) {
    throw new Error("Invalid auth environment: ENTRA_TENANT_ID, ENTRA_CLIENT_ID and ENTRA_CLIENT_SECRET must be set together");
  }
  return {
    secret: BETTER_AUTH_SECRET,
    appUrl: APP_URL,
    entra: setCount === 3 ? { tenantId: ENTRA_TENANT_ID!, clientId: ENTRA_CLIENT_ID!, clientSecret: ENTRA_CLIENT_SECRET! } : null,
  };
}

/** Boot-time check (instrumentation.ts): fail fast instead of at the first sign-in. */
export function validateAuthEnv(env: Record<string, string | undefined> = process.env): void {
  readAuthEnv(env);
}
```

`src/features/auth/_internal/policies.ts`:

```ts
import { asLocale, type Locale } from "@/shared/lib/i18n/config";

export type Role = "USER" | "STAFF" | "ADMIN";

/**
 * Who may receive an email sign-in link: unknown addresses (they become USER on first sign-in) and active USERs.
 * Staff and admins sign in with Microsoft 365 or a password (spec §5). The caller answers the same either way.
 */
export function magicLinkAllowed(user: { role: Role; isActive: boolean } | null): boolean {
  return user === null || (user.role === "USER" && user.isActive);
}

/** The language of a magic-link email, from the first path segment of the link's callbackURL (Thai if none). */
export function localeFromCallbackURL(magicLinkUrl: string): Locale {
  try {
    const callback = new URL(magicLinkUrl).searchParams.get("callbackURL");
    if (!callback) return asLocale(undefined);
    const path = new URL(callback, "http://placeholder.invalid").pathname;
    return asLocale(path.split("/")[1]);
  } catch {
    return asLocale(undefined);
  }
}

/**
 * Over better-auth's Microsoft profile mapping: Entra id_tokens often lack `email`, so fall back to
 * `preferred_username`, and treat the address as verified because the tenant is fixed to Chula's (decision 3).
 */
export function mapMicrosoftProfile(profile: { email?: string | null; preferred_username?: string | null }): {
  email?: string;
  emailVerified?: boolean;
} {
  const email = (profile.email || profile.preferred_username || "").trim().toLowerCase();
  return email ? { email, emailVerified: true } : {};
}

/** The rule shared by account deletion (here) and by disabling or demoting in /admin/users (plan 1F). */
export function wouldRemoveLastAdmin(target: { role: Role; isActive: boolean; activeAdminCount: number }): boolean {
  return target.role === "ADMIN" && target.isActive && target.activeAdminCount <= 1;
}
```

Run: `npx vitest run src/features/auth`
Expected: PASS, 5 auth-env tests and 9 policies tests.

- [ ] **Step 4: Add the magic-link email**

`src/shared/lib/i18n/messages/email.ts`:

```ts
import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "email.magicLink.subject": { th: "ลิงก์เข้าสู่ระบบ {siteName}", en: "Your sign-in link for {siteName}" },
  "email.magicLink.intro": {
    th: "กดปุ่มด้านล่างเพื่อเข้าสู่ระบบ {siteName}",
    en: "Use the button below to sign in to {siteName}.",
  },
  "email.magicLink.action": { th: "เข้าสู่ระบบ", en: "Sign in" },
  "email.magicLink.expiry": {
    th: "ลิงก์นี้ใช้ได้ครั้งเดียวและหมดอายุใน {minutes} นาที",
    en: "This link works once and expires in {minutes} minutes.",
  },
  "email.magicLink.ignore": {
    th: "ถ้าคุณไม่ได้ขอลิงก์นี้ ไม่ต้องทำอะไร บัญชีของคุณยังปลอดภัย",
    en: "If you did not ask for this link, you can ignore this email. Your account is safe.",
  },
};
```

Move the two `email.test.*` keys from `messages/core.ts` into this file. In `src/shared/lib/i18n/messages.ts`, add `import { MESSAGES as email } from "./messages/email";` and spread it: `...core, ...email,`.

In `src/shared/lib/email/templates.ts`:

```ts
/** One member per template. A plan that adds an email adds a member here and a `case` in renderEmail. */
export type EmailSpec =
  | { template: "test"; vars: { siteName: string } }
  | { template: "magic-link"; vars: { siteName: string; url: string; minutes: number } };
```

Replace `compose` with a version that takes an optional button:

```ts
interface EmailAction {
  label: string;
  url: string;
}

/** `subject`, every paragraph and the action label are plain text, escaped here once. The action URL is escaped as an attribute. */
function compose(locale: Locale, subject: string, paragraphs: string[], action?: EmailAction): RenderedEmail {
  const blocks = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`);
  if (action) {
    const button =
      `<p style="margin:0 0 24px"><a href="${escapeHtml(action.url)}" ` +
      `style="display:inline-block;background:#BF2C64;color:#ffffff;padding:12px 24px;border-radius:10px;` +
      `font-weight:700;text-decoration:none">${escapeHtml(action.label)}</a></p>`;
    blocks.splice(1, 0, button);
  }
  const html =
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>` +
    `<body style="font-family:Sarabun,Arial,sans-serif;font-size:16px;line-height:1.6;color:#1f2937">` +
    `<div style="max-width:560px;margin:0 auto;padding:24px">${blocks.join("")}</div></body></html>`;
  const textParts = action ? [paragraphs[0], `${action.label}: ${action.url}`, ...paragraphs.slice(1)] : paragraphs;
  return { subject, html, text: textParts.join("\n\n") };
}
```

The button colour `#BF2C64` is `--brand-deep`. White text on it is 5.59:1. Email clients cannot read CSS variables, so the value is written out.

Add the case to `renderEmail`:

```ts
    case "magic-link": {
      const { siteName, url, minutes } = spec.vars;
      return compose(
        locale,
        t("email.magicLink.subject", { siteName }),
        [t("email.magicLink.intro", { siteName }), t("email.magicLink.expiry", { minutes }), t("email.magicLink.ignore")],
        { label: t("email.magicLink.action"), url },
      );
    }
```

Run: `npx vitest run src/shared/lib/email src/shared/lib/i18n`
Expected: PASS. The two new template tests pass, and the message-completeness test still passes.

- [ ] **Step 5: Write the better-auth instance**

`src/features/auth/_internal/magic-link-mail.ts`:

```ts
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { translate } from "@/shared/lib/i18n/translate";
import { localeFromCallbackURL } from "./policies";

/** Spec §5: an email sign-in link works once and expires in 15 minutes. */
export const MAGIC_LINK_MINUTES = 15;

/** Queue the sign-in email, in the language of the page that asked for it. Throws QueueUnavailableError when Redis is down. */
export async function deliverMagicLink({ email, url }: { email: string; url: string }): Promise<void> {
  const locale = localeFromCallbackURL(url);
  await enqueueEmail({
    to: email,
    locale,
    template: "magic-link",
    vars: { siteName: translate(locale, "site.name"), url, minutes: MAGIC_LINK_MINUTES },
  });
}
```

`src/features/auth/_internal/auth.ts`:

```ts
import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { QueueUnavailableError } from "@/shared/lib/infra/queue/define-queue";
import { readAuthEnv } from "./auth-env";
import { deliverMagicLink, MAGIC_LINK_MINUTES } from "./magic-link-mail";
import { magicLinkAllowed, mapMicrosoftProfile, wouldRemoveLastAdmin } from "./policies";

const env = readAuthEnv(process.env);

/**
 * The better-auth instance (spec §5). The numbered decisions are in docs/superpowers/plans/2026-12-09-u-faq-1b-auth-theme.md.
 * - Microsoft 365 (Entra ID, Chula's tenant only) when ENTRA_* are set; accounts link to pre-created staff rows by email.
 * - Email links for USER accounts only; staff and admin addresses get the same answer but no email.
 * - Email + password only for accounts made by `npm run admin:create`: sign-up is off.
 */
export const auth = betterAuth({
  appName: "U-FAQ",
  baseURL: env.appUrl,
  secret: env.secret,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  advanced: { database: { generateId: "uuid" } },
  emailAndPassword: { enabled: true, disableSignUp: true },
  socialProviders: env.entra
    ? {
        microsoft: {
          clientId: env.entra.clientId,
          clientSecret: env.entra.clientSecret,
          tenantId: env.entra.tenantId,
          prompt: "select_account",
          disableProfilePhoto: true,
          mapProfileToUser: mapMicrosoftProfile,
        },
      }
    : {},
  account: { accountLinking: { enabled: true, trustedProviders: ["microsoft"] } },
  user: {
    additionalFields: {
      role: { type: ["USER", "STAFF", "ADMIN"], required: false, defaultValue: "USER", input: false },
      isActive: { type: "boolean", required: false, defaultValue: true, input: false },
      locale: { type: ["th", "en"], required: false, defaultValue: "th", input: false },
    },
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        const target = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, isActive: true } });
        if (!target) return;
        const activeAdminCount = await prisma.user.count({ where: { role: "ADMIN", isActive: true } });
        if (wouldRemoveLastAdmin({ ...target, activeAdminCount })) {
          throw new APIError("BAD_REQUEST", { code: "LAST_ADMIN", message: "The last active admin cannot delete their account" });
        }
      },
    },
  },
  rateLimit: { storage: "database" },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { isActive: true } });
          if (!user?.isActive) {
            throw new APIError("FORBIDDEN", { code: "ACCOUNT_DISABLED", message: "This account is disabled" });
          }
        },
      },
    },
  },
  onAPIError: { errorURL: "/th/login" },
  plugins: [
    magicLink({
      expiresIn: MAGIC_LINK_MINUTES * 60,
      sendMagicLink: async ({ email, url }) => {
        const user = await prisma.user.findUnique({
          where: { email: email.toLowerCase() },
          select: { role: true, isActive: true },
        });
        if (!magicLinkAllowed(user)) {
          logger.info("magic link not sent: the account is not eligible", { component: "auth" });
          return;
        }
        try {
          await deliverMagicLink({ email, url });
        } catch (err) {
          if (err instanceof QueueUnavailableError) {
            throw new APIError("SERVICE_UNAVAILABLE", { code: "EMAIL_UNAVAILABLE", message: "Email is temporarily unavailable" });
          }
          throw err;
        }
      },
    }),
    nextCookies(), // must stay last
  ],
});

export type AuthSession = typeof auth.$Infer.Session;

export function isMicrosoftEnabled(): boolean {
  return env.entra !== null;
}
```

If `tsc` rejects the type of `mapProfileToUser` or of `type: ["USER", "STAFF", "ADMIN"]`, make the smallest change that compiles without changing behaviour, and report it. For example, wrap the mapper as `(profile) => mapMicrosoftProfile(profile)`.

`src/features/auth/server.ts`:

```ts
import "server-only";

/** The server-only face of the auth feature. Other code imports auth from here, never from _internal. */
export { auth, isMicrosoftEnabled, type AuthSession } from "./_internal/auth";
export { readAuthEnv, validateAuthEnv, type AuthEnv } from "./_internal/auth-env";
export { wouldRemoveLastAdmin, type Role } from "./_internal/policies";
```

`src/app/api/auth/[...all]/route.ts`:

```ts
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/features/auth/server";

/** better-auth's endpoints: sign-in (email link, password, Microsoft), callbacks, session, sign-out, delete-user. */
export const { GET, POST } = toNextJsHandler(auth);
```

In `src/instrumentation.ts`, after `validateEnv();` add:

```ts
  const { validateAuthEnv } = await import("@/features/auth/server");
  validateAuthEnv();
```

- [ ] **Step 6: Environment for dev, tests, containers and the image build**

Append to `.env.example`:

```bash
# Session signing key, 32+ characters. Generate a real one: openssl rand -base64 32
BETTER_AUTH_SECRET=dev-only-secret-change-me-0123456789abcdef
# Microsoft 365 (Entra ID). Leave all three empty to hide the Microsoft button.
# Redirect URI to register in Entra: <APP_URL>/api/auth/callback/microsoft
ENTRA_TENANT_ID=
ENTRA_CLIENT_ID=
ENTRA_CLIENT_SECRET=
```

Append the same five lines to the local `.env` (it is git-ignored). Do not print `.env`.

In `tests/db/env.ts`, append:

```ts
process.env.BETTER_AUTH_SECRET = "test-only-secret-0123456789abcdef0123";
process.env.ENTRA_TENANT_ID = "";
process.env.ENTRA_CLIENT_ID = "";
process.env.ENTRA_CLIENT_SECRET = "";
```

In `docker-compose.yml`, under `environment: &app-env`, after `MAIL_FROM`, add:

```yaml
      BETTER_AUTH_SECRET: ${BETTER_AUTH_SECRET:?set BETTER_AUTH_SECRET (32+ characters) in .env}
      ENTRA_TENANT_ID: ${ENTRA_TENANT_ID:-}
      ENTRA_CLIENT_ID: ${ENTRA_CLIENT_ID:-}
      ENTRA_CLIENT_SECRET: ${ENTRA_CLIENT_SECRET:-}
```

In `Dockerfile`, builder stage, after `ENV NODE_ENV=production`, add:

```dockerfile
# `next build` loads route modules, and auth.ts checks its settings on load. These build-only values never reach the
# runner stage: there the real values come from the environment.
ENV BETTER_AUTH_SECRET=build-only-placeholder-not-used-at-runtime
ENV APP_URL=http://localhost:3000
```

- [ ] **Step 7: Write the db test helpers and the failing db test**

`tests/db/auth-helpers.ts`:

```ts
import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/shared/lib/infra/prisma";

/** Matches APP_URL in tests/db/env.ts, which is better-auth's baseURL. */
export const BASE = "http://localhost:3000";

export async function createCredentialUser(opts: {
  email: string;
  password: string;
  role?: "USER" | "STAFF" | "ADMIN";
  isActive?: boolean;
}) {
  const user = await prisma.user.create({
    data: { email: opts.email, name: opts.email.split("@")[0], role: opts.role ?? "USER", isActive: opts.isActive ?? true, emailVerified: true },
  });
  await prisma.account.create({
    data: { userId: user.id, providerId: "credential", accountId: user.id, password: await hashPassword(opts.password) },
  });
  return user;
}

export function authRequest(path: string, init: { method?: "GET" | "POST"; body?: unknown; cookie?: string } = {}): Request {
  const headers: Record<string, string> = { origin: BASE };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  return new Request(path.startsWith("http") ? path : `${BASE}/api/auth${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

/** The `name=value` pairs of a response's Set-Cookie headers, ready for a Cookie header. */
export function cookiesOf(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
}

export const AUTH_TABLES = '"users", "sessions", "accounts", "verifications", "rate_limits", "articles", "article_translations"';
```

`tests/db/auth.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// nextCookies() writes cookies through next/headers, which only works inside a Next request scope.
vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
// Capture the link instead of queueing an email.
vi.mock("@/features/auth/_internal/magic-link-mail", () => ({
  MAGIC_LINK_MINUTES: 15,
  deliverMagicLink: vi.fn(async () => undefined),
}));

import { auth } from "@/features/auth/server";
import { deliverMagicLink } from "@/features/auth/_internal/magic-link-mail";
import { prisma } from "@/shared/lib/infra/prisma";
import { AUTH_TABLES, authRequest, cookiesOf, createCredentialUser } from "./auth-helpers";

const deliver = vi.mocked(deliverMagicLink);

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE ${AUTH_TABLES} CASCADE`);
  deliver.mockClear();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function requestLink(email: string, callbackURL = "/en/account") {
  return auth.handler(authRequest("/sign-in/magic-link", { body: { email, callbackURL, errorCallbackURL: "/en/login" } }));
}

describe("email sign-in link", () => {
  it("sends a link to a new address, and the link signs in a new verified USER", async () => {
    const res = await requestLink("New.Person@Example.com");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: true });
    expect(deliver).toHaveBeenCalledTimes(1);

    const { url } = deliver.mock.calls[0][0];
    const verified = await auth.handler(authRequest(url));
    expect(verified.status).toBe(302);
    expect(verified.headers.get("location")).toMatch(/\/en\/account$/);
    expect(cookiesOf(verified)).toContain("better-auth.session_token=");

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "new.person@example.com" } });
    expect(user).toMatchObject({ role: "USER", isActive: true, emailVerified: true });
  });

  it("works once: the second click is refused", async () => {
    await requestLink("once@example.com");
    const { url } = deliver.mock.calls[0][0];
    await auth.handler(authRequest(url));
    const again = await auth.handler(authRequest(url));
    expect(again.status).toBe(302);
    expect(again.headers.get("location")).toMatch(/error=/);
  });

  it("answers the same for a STAFF address but sends nothing", async () => {
    await prisma.user.create({ data: { email: "staff@example.com", name: "Staff", role: "STAFF", emailVerified: true } });
    const res = await requestLink("staff@example.com");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: true });
    expect(deliver).not.toHaveBeenCalled();
  });

  it("sends nothing to an inactive USER", async () => {
    await prisma.user.create({ data: { email: "off@example.com", name: "Off", isActive: false, emailVerified: true } });
    await requestLink("off@example.com");
    expect(deliver).not.toHaveBeenCalled();
  });
});

describe("password sign-in", () => {
  it("signs in a credential account and refuses it once it is inactive", async () => {
    const user = await createCredentialUser({ email: "admin@example.com", password: "a-long-password-1", role: "ADMIN" });
    const ok = await auth.handler(authRequest("/sign-in/email", { body: { email: "admin@example.com", password: "a-long-password-1" } }));
    expect(ok.status).toBe(200);
    expect(cookiesOf(ok)).toContain("better-auth.session_token=");

    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    await prisma.session.deleteMany({});
    const refused = await auth.handler(
      authRequest("/sign-in/email", { body: { email: "admin@example.com", password: "a-long-password-1" } }),
    );
    expect(refused.status).toBe(403);
    expect(await prisma.session.count()).toBe(0);
  });

  it("refuses a wrong password", async () => {
    await createCredentialUser({ email: "user@example.com", password: "a-long-password-1" });
    const res = await auth.handler(authRequest("/sign-in/email", { body: { email: "user@example.com", password: "wrong-password-0" } }));
    expect(res.status).toBe(401);
  });
});

describe("delete account", () => {
  async function signIn(email: string, password: string): Promise<string> {
    const res = await auth.handler(authRequest("/sign-in/email", { body: { email, password } }));
    expect(res.status).toBe(200);
    return cookiesOf(res);
  }

  it("deletes the account; the person's articles stay, with no author", async () => {
    const user = await createCredentialUser({ email: "writer@example.com", password: "a-long-password-1", role: "STAFF" });
    const article = await prisma.article.create({ data: { type: "FAQ", createdById: user.id } });
    const cookie = await signIn("writer@example.com", "a-long-password-1");

    const res = await auth.handler(authRequest("/delete-user", { body: {}, cookie }));
    expect(res.status).toBe(200);
    expect(await prisma.user.count({ where: { id: user.id } })).toBe(0);
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).createdById).toBeNull();
  });

  it("refuses to delete the last active ADMIN", async () => {
    const admin = await createCredentialUser({ email: "only@example.com", password: "a-long-password-1", role: "ADMIN" });
    const cookie = await signIn("only@example.com", "a-long-password-1");

    const res = await auth.handler(authRequest("/delete-user", { body: {}, cookie }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "LAST_ADMIN" });
    expect(await prisma.user.count({ where: { id: admin.id } })).toBe(1);
  });
});
```

These status codes and codes come from the better-auth 1.7.14 source. If one differs at runtime, do not change the assertion. Report the actual value and the better-auth file that produces it.

Run: `npm run test:db -- tests/db/auth.db.test.ts`
Expected: PASS, 8 tests. This step comes after Step 5, so the test passes on its first run. Its value is the integration check.

- [ ] **Step 8: Verify the whole task**

Run: `npm run check`
Expected: clean. The unit total grows by 16 (5 auth-env, 9 policies, 2 template).

Run: `npm run test:db`
Expected: 24 pass (16 + 8).

Start `npx next dev -p 3010` in the background, then:

```bash
curl -s http://localhost:3010/api/auth/get-session
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3010/api/auth/sign-in/email -H 'content-type: application/json' -H 'origin: http://localhost:3010' -d '{"email":"nobody@example.com","password":"wrong-password-0"}'
```

Expected: `null`, then `401`. The dev server's APP_URL is `http://localhost:3000` from `.env`. If better-auth refuses the 3010 origin with 403, run the second command with `-H 'origin: http://localhost:3000'` instead, and report it.

Stop the dev server.

- [ ] **Step 9: Commit**

```bash
git add src/features/auth "src/app/api/auth" src/shared/lib/email src/shared/lib/i18n src/instrumentation.ts .env.example tests/db/env.ts tests/db/auth-helpers.ts tests/db/auth.db.test.ts docker-compose.yml Dockerfile package.json package-lock.json
git commit -m "feat(auth): better-auth with Microsoft 365, email links, password and account deletion"
```

---

### Task 4: `requireRole`, the current user, and the account API

**Files:**
- Create: `src/features/auth/_internal/authorize.ts`, `authorize.test.ts`
- Create: `src/features/auth/_internal/session.ts`, `session.test.ts`
- Create: `src/features/auth/_internal/account.service.ts`
- Create: `src/shared/lib/http/origin.ts`, `origin.test.ts`
- Create: `src/app/api/v1/admin/me/route.ts`, `src/app/api/v1/account/route.ts`
- Modify: `src/features/auth/server.ts`
- Test: `tests/db/account-api.db.test.ts`

**Interfaces:**
- Consumes: `auth` (Task 3), `errors`, `handleApiError`, `ok` (1A), `LOCALE_COOKIE`, `asLocale`
- Produces, all from `@/features/auth/server`:
  - `interface CurrentUser { id: string; name: string; email: string; role: Role; locale: Locale }`.
  - `getCurrentUser(requestHeaders?: Headers): Promise<CurrentUser | null>`. It returns null when there is no session or the account is inactive.
  - `requireRole(roles: readonly Role[], requestHeaders?: Headers): Promise<CurrentUser>`. It throws `AppError` 401 `UNAUTHORIZED` or 403 `FORBIDDEN`; an empty `roles` means any signed-in user.
  - `authorize(user, roles)` and `STAFF_ROLES = ["STAFF", "ADMIN"]`.
  - `updateProfile(userId, input)`.
- Also produces:
  - `assertSameOrigin(request: Request, appUrl: string): void` from `@/shared/lib/http/origin`.
  - `GET /api/v1/admin/me` (STAFF/ADMIN).
  - `PATCH /api/v1/account` (any signed-in user), with body `{ name?: string; locale?: "th" | "en" }`. It answers `ok({ name, locale })`, and when `locale` is in the body it also sets the `NEXT_LOCALE` cookie for one year.

- [ ] **Step 1: Write the failing unit tests**

`src/features/auth/_internal/authorize.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { authorize, STAFF_ROLES, type CurrentUser } from "./authorize";

const user = (role: CurrentUser["role"]): CurrentUser => ({ id: "u1", name: "N", email: "n@example.com", role, locale: "th" });

describe("authorize", () => {
  it("refuses no user as unauthenticated", () => {
    expect(authorize(null, STAFF_ROLES)).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("refuses a role outside the list as forbidden", () => {
    expect(authorize(user("USER"), STAFF_ROLES)).toEqual({ ok: false, reason: "forbidden" });
    expect(authorize(user("STAFF"), ["ADMIN"])).toEqual({ ok: false, reason: "forbidden" });
  });

  it("allows a role in the list, and any user when the list is empty", () => {
    expect(authorize(user("STAFF"), STAFF_ROLES)).toEqual({ ok: true, user: user("STAFF") });
    expect(authorize(user("ADMIN"), ["ADMIN"])).toMatchObject({ ok: true });
    expect(authorize(user("USER"), [])).toMatchObject({ ok: true });
  });
});
```

`src/features/auth/_internal/session.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
vi.mock("./auth", () => ({ auth: { api: { getSession } } }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers({ cookie: "from-next" })) }));

import { getCurrentUser, requireRole } from "./session";

const sessionFor = (user: Record<string, unknown>) => ({
  session: { id: "s1" },
  user: { id: "u1", name: "N", email: "n@example.com", role: "STAFF", isActive: true, locale: "en", ...user },
});

beforeEach(() => getSession.mockReset());

describe("getCurrentUser", () => {
  it("maps the session user and uses the given headers", async () => {
    getSession.mockResolvedValue(sessionFor({}));
    const headers = new Headers({ cookie: "given" });
    expect(await getCurrentUser(headers)).toEqual({ id: "u1", name: "N", email: "n@example.com", role: "STAFF", locale: "en" });
    expect(getSession).toHaveBeenCalledWith({ headers });
  });

  it("falls back to the Next request headers", async () => {
    getSession.mockResolvedValue(null);
    await getCurrentUser();
    expect(getSession.mock.calls[0][0].headers.get("cookie")).toBe("from-next");
  });

  it("treats an inactive account as signed out", async () => {
    getSession.mockResolvedValue(sessionFor({ isActive: false }));
    expect(await getCurrentUser(new Headers())).toBeNull();
  });
});

describe("requireRole", () => {
  it("throws 401 without a session and 403 for a wrong role", async () => {
    getSession.mockResolvedValue(null);
    await expect(requireRole(["STAFF"], new Headers())).rejects.toMatchObject({ statusCode: 401, code: "UNAUTHORIZED" });
    getSession.mockResolvedValue(sessionFor({ role: "USER" }));
    await expect(requireRole(["STAFF"], new Headers())).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
  });

  it("returns the user when the role matches", async () => {
    getSession.mockResolvedValue(sessionFor({ role: "ADMIN" }));
    await expect(requireRole(["STAFF", "ADMIN"], new Headers())).resolves.toMatchObject({ role: "ADMIN" });
  });
});
```

`src/shared/lib/http/origin.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "./origin";

const req = (origin?: string) =>
  new Request("http://localhost:3000/api/v1/account", { method: "PATCH", headers: origin ? { origin } : {} });

describe("assertSameOrigin", () => {
  it("accepts the app's own origin, ignoring a trailing path in APP_URL", () => {
    expect(() => assertSameOrigin(req("http://localhost:3000"), "http://localhost:3000/")).not.toThrow();
  });

  it("refuses another origin and a missing Origin header with 403", () => {
    expect(() => assertSameOrigin(req("https://evil.example"), "http://localhost:3000")).toThrow(
      expect.objectContaining({ statusCode: 403 }),
    );
    expect(() => assertSameOrigin(req(), "http://localhost:3000")).toThrow(expect.objectContaining({ statusCode: 403 }));
  });
});
```

Run: `npx vitest run src/features/auth/_internal/authorize.test.ts src/features/auth/_internal/session.test.ts src/shared/lib/http`
Expected: FAIL (modules missing).

- [ ] **Step 2: Write `authorize.ts`, `session.ts` and `origin.ts`**

`src/features/auth/_internal/authorize.ts`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";
import type { Role } from "./policies";

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  locale: Locale;
}

export const STAFF_ROLES: readonly Role[] = ["STAFF", "ADMIN"];

export type Authorization = { ok: true; user: CurrentUser } | { ok: false; reason: "unauthenticated" | "forbidden" };

/** The one access rule (spec §5): `roles` lists who may pass; an empty list means any signed-in user. */
export function authorize(user: CurrentUser | null, roles: readonly Role[]): Authorization {
  if (!user) return { ok: false, reason: "unauthenticated" };
  if (roles.length > 0 && !roles.includes(user.role)) return { ok: false, reason: "forbidden" };
  return { ok: true, user };
}
```

`src/features/auth/_internal/session.ts`:

```ts
import "server-only";
import { headers } from "next/headers";
import { asLocale } from "@/shared/lib/i18n/config";
import { errors } from "@/shared/lib/utils/errors";
import { auth } from "./auth";
import { authorize, type CurrentUser } from "./authorize";
import type { Role } from "./policies";

/**
 * The signed-in, active user, or null. Route handlers pass `request.headers`; pages and layouts pass nothing and the
 * Next request headers are used.
 */
export async function getCurrentUser(requestHeaders?: Headers): Promise<CurrentUser | null> {
  const result = await auth.api.getSession({ headers: requestHeaders ?? (await headers()) });
  if (!result || !result.user.isActive) return null;
  const { id, name, email, role, locale } = result.user;
  return { id, name, email, role: role as Role, locale: asLocale(locale) };
}

/** Every API under /api/v1/admin calls this (spec §5). Throws AppError 401 / 403, which handleApiError answers. */
export async function requireRole(roles: readonly Role[], requestHeaders?: Headers): Promise<CurrentUser> {
  const result = authorize(await getCurrentUser(requestHeaders), roles);
  if (result.ok) return result.user;
  throw result.reason === "unauthenticated" ? errors.unauthorized() : errors.forbidden();
}
```

`src/shared/lib/http/origin.ts`:

```ts
import { errors } from "@/shared/lib/utils/errors";

/** Spec §10: an API that changes data accepts only requests whose Origin is the app's own (APP_URL). */
export function assertSameOrigin(request: Request, appUrl: string): void {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(appUrl).origin) {
    throw errors.forbidden("คำขอนี้ไม่ได้มาจากเว็บไซต์ของระบบ");
  }
}
```

Run the three test files again.
Expected: PASS, 3 authorize, 5 session and 2 origin tests.

- [ ] **Step 3: Write the account service and the two routes**

`src/features/auth/_internal/account.service.ts`:

```ts
import "server-only";
import { z } from "zod";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import { prisma } from "@/shared/lib/infra/prisma";

export const profileInput = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    locale: z.enum(LOCALES).optional(),
  })
  .refine((value) => value.name !== undefined || value.locale !== undefined, { message: "nothing to update" });

export type ProfileInput = z.infer<typeof profileInput>;

/** Change the signed-in person's own name and language. Role and active state are never changed here. */
export async function updateProfile(userId: string, input: ProfileInput): Promise<{ name: string; locale: Locale }> {
  return prisma.user.update({
    where: { id: userId },
    data: input,
    select: { name: true, locale: true },
  });
}
```

Extend `src/features/auth/server.ts`:

```ts
import "server-only";

/** The server-only face of the auth feature. Other code imports auth from here, never from _internal. */
export { auth, isMicrosoftEnabled, type AuthSession } from "./_internal/auth";
export { readAuthEnv, validateAuthEnv, type AuthEnv } from "./_internal/auth-env";
export { wouldRemoveLastAdmin, type Role } from "./_internal/policies";
export { authorize, STAFF_ROLES, type Authorization, type CurrentUser } from "./_internal/authorize";
export { getCurrentUser, requireRole } from "./_internal/session";
export { profileInput, updateProfile, type ProfileInput } from "./_internal/account.service";
```

`src/app/api/v1/admin/me/route.ts`:

```ts
import { requireRole, STAFF_ROLES } from "@/features/auth/server";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** The signed-in staff member. The smallest admin API: it proves requireRole guards /api/v1/admin. */
export async function GET(request: Request) {
  try {
    return ok(await requireRole(STAFF_ROLES, request.headers));
  } catch (error) {
    return handleApiError(error);
  }
}
```

`src/app/api/v1/account/route.ts`:

```ts
import { profileInput, requireRole, updateProfile } from "@/features/auth/server";
import { assertSameOrigin } from "@/shared/lib/http/origin";
import { LOCALE_COOKIE } from "@/shared/lib/i18n/config";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

const ONE_YEAR = 60 * 60 * 24 * 365;

/** Change your own name and language. A language change also sets the NEXT_LOCALE cookie (used by `/` and /admin). */
export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request, process.env.APP_URL ?? "");
    const user = await requireRole([], request.headers);
    const input = profileInput.parse(await request.json());
    const profile = await updateProfile(user.id, input);
    const res = ok(profile);
    if (input.locale) {
      res.cookies.set(LOCALE_COOKIE, input.locale, { path: "/", maxAge: ONE_YEAR, sameSite: "lax" });
    }
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
```

- [ ] **Step 4: Write the db test for the routes**

`tests/db/account-api.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { auth } from "@/features/auth/server";
import { GET as getMe } from "@/app/api/v1/admin/me/route";
import { PATCH as patchAccount } from "@/app/api/v1/account/route";
import { prisma } from "@/shared/lib/infra/prisma";
import { AUTH_TABLES, BASE, authRequest, cookiesOf, createCredentialUser } from "./auth-helpers";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE ${AUTH_TABLES} CASCADE`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function signedIn(role: "USER" | "STAFF" | "ADMIN"): Promise<string> {
  const email = `${role.toLowerCase()}@example.com`;
  await createCredentialUser({ email, password: "a-long-password-1", role });
  const res = await auth.handler(authRequest("/sign-in/email", { body: { email, password: "a-long-password-1" } }));
  return cookiesOf(res);
}

const meRequest = (cookie?: string) => new Request(`${BASE}/api/v1/admin/me`, { headers: cookie ? { cookie } : {} });

function accountRequest(body: unknown, cookie: string, origin = BASE) {
  return new Request(`${BASE}/api/v1/account`, {
    method: "PATCH",
    headers: { cookie, origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("GET /api/v1/admin/me", () => {
  it("answers 401 without a session", async () => {
    expect((await getMe(meRequest())).status).toBe(401);
  });

  it("answers 403 to a USER", async () => {
    expect((await getMe(meRequest(await signedIn("USER")))).status).toBe(403);
  });

  it("returns the staff member", async () => {
    const res = await getMe(meRequest(await signedIn("STAFF")));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, data: { email: "staff@example.com", role: "STAFF" } });
  });
});

describe("PATCH /api/v1/account", () => {
  it("changes the name and language and sets the locale cookie", async () => {
    const res = await patchAccount(accountRequest({ name: "  Malee  ", locale: "en" }, await signedIn("USER")));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { name: "Malee", locale: "en" } });
    expect(res.headers.get("set-cookie")).toMatch(/NEXT_LOCALE=en/);
    expect(await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } })).toMatchObject({ name: "Malee", locale: "en" });
  });

  it("refuses another origin (403), a bad language (422) and an empty body (422)", async () => {
    const cookie = await signedIn("USER");
    expect((await patchAccount(accountRequest({ name: "X" }, cookie, "https://evil.example"))).status).toBe(403);
    expect((await patchAccount(accountRequest({ locale: "fr" }, cookie))).status).toBe(422);
    expect((await patchAccount(accountRequest({}, cookie))).status).toBe(422);
  });

  it("cannot change the role", async () => {
    await patchAccount(accountRequest({ name: "Y", role: "ADMIN" }, await signedIn("USER")));
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } })).role).toBe("USER");
  });
});
```

`APP_URL` in the db run is `http://localhost:3000` (= `BASE`), so `assertSameOrigin` accepts `BASE`.

Run: `npm run test:db -- tests/db/account-api.db.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Verify**

Run: `npm run check`
Expected: clean. The unit total grows by 10 (3 authorize, 5 session, 2 origin).

Run: `npm run test:db`
Expected: 30 pass (24 + 6).

- [ ] **Step 6: Commit**

```bash
git add src/features/auth src/shared/lib/http "src/app/api/v1/admin" "src/app/api/v1/account" tests/db/account-api.db.test.ts
git commit -m "feat(auth): requireRole, current user and the account API"
```

---

### Task 5: `npm run admin:create`

**Files:**
- Create: `src/features/auth/_internal/admin-create.ts`
- Create: `scripts/admin-create.ts`
- Modify: `src/features/auth/server.ts`, `package.json`, `README.md`
- Test: `tests/db/admin-create.db.test.ts`

**Interfaces:**
- Consumes: `prisma`, `hashPassword` / `verifyPassword` from `better-auth/crypto`
- Produces:
  - `createAdmin(input: { email: string; password: string; name?: string }): Promise<{ id: string; created: boolean }>` from `@/features/auth/server`.
  - `npm run admin:create -- --email <email> [--name <name>] [--password <password>]`. The password can also come from `ADMIN_PASSWORD`, which keeps it out of shell history.

- [ ] **Step 1: Write the failing db test**

`tests/db/admin-create.db.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { verifyPassword } from "better-auth/crypto";
import { auth, createAdmin } from "@/features/auth/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { AUTH_TABLES, authRequest } from "./auth-helpers";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`TRUNCATE ${AUTH_TABLES} CASCADE`);
});

afterAll(async () => {
  await prisma.$disconnect();
});

const credential = (userId: string) => prisma.account.findMany({ where: { userId, providerId: "credential" } });

describe("createAdmin", () => {
  it("creates a verified, active ADMIN with a password that signs in", async () => {
    const { id, created } = await createAdmin({ email: "Root@Example.com", password: "a-very-long-password" });
    expect(created).toBe(true);
    expect(await prisma.user.findUniqueOrThrow({ where: { id } })).toMatchObject({
      email: "root@example.com",
      name: "root",
      role: "ADMIN",
      isActive: true,
      emailVerified: true,
    });

    const res = await auth.handler(
      authRequest("/sign-in/email", { body: { email: "root@example.com", password: "a-very-long-password" } }),
    );
    expect(res.status).toBe(200);
  });

  it("promotes an existing account and replaces its password, keeping one credential", async () => {
    const existing = await prisma.user.create({ data: { email: "malee@example.com", name: "Malee", isActive: false } });
    await createAdmin({ email: "malee@example.com", password: "first-long-password" });
    const { id, created } = await createAdmin({ email: "malee@example.com", password: "second-long-password", name: "Malee K." });

    expect(created).toBe(false);
    expect(id).toBe(existing.id);
    expect(await prisma.user.findUniqueOrThrow({ where: { id } })).toMatchObject({
      name: "Malee K.",
      role: "ADMIN",
      isActive: true,
      emailVerified: true,
    });
    const accounts = await credential(id);
    expect(accounts).toHaveLength(1);
    expect(await verifyPassword({ hash: accounts[0].password!, password: "second-long-password" })).toBe(true);
  });

  it("refuses a password shorter than 12 characters and a bad email", async () => {
    await expect(createAdmin({ email: "a@example.com", password: "short" })).rejects.toThrow(/12/);
    await expect(createAdmin({ email: "not-an-email", password: "a-very-long-password" })).rejects.toThrow(/email/i);
    expect(await prisma.user.count()).toBe(0);
  });
});
```

Run: `npm run test:db -- tests/db/admin-create.db.test.ts`
Expected: FAIL, because `createAdmin` is not exported.

- [ ] **Step 2: Write `createAdmin`**

`src/features/auth/_internal/admin-create.ts`:

```ts
import "server-only";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { prisma } from "@/shared/lib/infra/prisma";

const input = z.object({
  email: z.email({ message: "a valid email is required" }).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(12, "the password must be at least 12 characters").max(128),
  name: z.string().trim().min(1).max(100).optional(),
});

/**
 * Create the first or the backup ADMIN, or turn an existing account into an active ADMIN with this password (spec §5).
 * The row is emailVerified = true: an unverified row would block Microsoft linking and could be wiped by an email-link
 * sign-in (plan decision 2). The credential account has the same shape better-auth's sign-up writes.
 */
export async function createAdmin(raw: { email: string; password: string; name?: string }): Promise<{ id: string; created: boolean }> {
  const { email, password, name } = input.parse(raw);
  const hash = await hashPassword(password);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email }, select: { id: true } });
    const user = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: { role: "ADMIN", isActive: true, emailVerified: true, ...(name ? { name } : {}) },
          select: { id: true },
        })
      : await tx.user.create({
          data: { email, name: name ?? email.split("@")[0], role: "ADMIN", isActive: true, emailVerified: true },
          select: { id: true },
        });

    const account = await tx.account.findFirst({ where: { userId: user.id, providerId: "credential" }, select: { id: true } });
    if (account) {
      await tx.account.update({ where: { id: account.id }, data: { password: hash } });
    } else {
      await tx.account.create({ data: { userId: user.id, providerId: "credential", accountId: user.id, password: hash } });
    }
    return { id: user.id, created: !existing };
  });
}
```

Add to `src/features/auth/server.ts`:

```ts
export { createAdmin } from "./_internal/admin-create";
```

Run: `npm run test:db -- tests/db/admin-create.db.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 3: Write the script**

`scripts/admin-create.ts`:

```ts
/**
 * `npm run admin:create -- --email admin@chula.ac.th [--name "Name"] [--password ...]`
 * Creates the first or the backup ADMIN, or resets an admin's password (spec §5). Prefer ADMIN_PASSWORD over --password:
 * a password on the command line stays in the shell history.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

function flag(name: string): string | undefined {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
}

async function main() {
  const email = flag("email");
  const password = flag("password") ?? process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.error('usage: ADMIN_PASSWORD=... npm run admin:create -- --email <email> [--name "<name>"]');
    process.exit(2);
  }
  const { createAdmin } = await import("@/features/auth/server");
  const { created } = await createAdmin({ email, password, name: flag("name") });
  console.log(created ? "created a new ADMIN account" : "updated the account: it is now an active ADMIN with the new password");
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error("admin:create failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
```

In `package.json` `scripts`, add after `"sync:liyon"`:

```json
    "admin:create": "tsx --conditions=react-server scripts/admin-create.ts",
```

`--conditions=react-server` makes `server-only` resolve to its empty server build outside Next, the same as `worker` and `mail:test`.

- [ ] **Step 4: Run it against the dev database**

```bash
ADMIN_PASSWORD='dev-admin-password-123' npm run admin:create -- --email admin@example.com --name "Dev Admin"
```

Expected: `created a new ADMIN account`, or the `updated …` line on a second run. Exit code 0.

- [ ] **Step 5: Document**

In `README.md`, in the "First run" block, add after `npm run db:migrate`:

```bash
ADMIN_PASSWORD='choose-a-long-password' npm run admin:create -- --email you@example.com --name "Your Name"
```

Add these rows to the Commands table:

```markdown
| `npm run admin:create -- --email <email>` | Create an ADMIN (or reset one's password). Password from `ADMIN_PASSWORD` |
| `npm run sync:liyon` | Copy the Liyon theme CSS from `/Users/jira/Liyon-Theme` (never edit the copies) |
```

Add a section before "Running in containers":

```markdown
## Signing in

- Staff and admins: Microsoft 365, when `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID` and `ENTRA_CLIENT_SECRET` are set.
  Register the redirect URI `<APP_URL>/api/auth/callback/microsoft` in Entra ID. An admin adds staff by email first.
- General users: Microsoft 365 or an email link (read it in Mailpit during development).
- The backup admin: email and password, made by `npm run admin:create`.
```

- [ ] **Step 6: Verify and commit**

Run: `npm run check`
Expected: clean; no new unit tests in this task.

Run: `npm run test:db`
Expected: 33 pass (30 + 3).

```bash
git add src/features/auth scripts/admin-create.ts tests/db/admin-create.db.test.ts package.json README.md
git commit -m "feat(auth): admin:create script for the first and backup ADMIN"
```

---

### Task 6: Login page

**Files:**
- Create: `src/shared/lib/i18n/switch-locale.ts`, `switch-locale.test.ts`
- Create: `src/shared/components/language-switcher.tsx`, `src/shared/components/brand-mark.tsx`, `src/shared/components/auth-card.tsx`
- Create: `src/features/auth/_internal/login-helpers.ts`, `login-helpers.test.ts`
- Create: `src/features/auth/auth-client.ts`
- Create: `src/features/auth/components/login-card.tsx`, `microsoft-button.tsx`, `magic-link-form.tsx`, `password-form.tsx`
- Create: `src/features/auth/index.ts`
- Create: `src/shared/lib/i18n/messages/auth.ts`
- Create: `src/app/[locale]/login/page.tsx`
- Modify: `src/shared/lib/i18n/messages.ts`, `src/features/auth/server.ts`

**Interfaces:**
- Consumes: `getCurrentUser`, `isMicrosoftEnabled` (server), `useT`, `useLocale` (1A)
- Produces:
  - `switchLocalePath(pathname, target)` and `localeCookie(locale)` from `@/shared/lib/i18n/switch-locale`.
  - `<LanguageSwitcher />`, `<BrandMark />` and `<AuthCard title sub? footer?>` from `@/shared/components/*`.
  - `authClient` from `@/features/auth`.
  - `safeCallbackPath(raw, locale)` and `loginErrorKey(code)` from `@/features/auth/server`.
  - The page `/[locale]/login?callbackURL=&error=`.

- [ ] **Step 1: Write the failing unit tests**

`src/shared/lib/i18n/switch-locale.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { localeCookie, switchLocalePath } from "./switch-locale";

describe("switchLocalePath", () => {
  it("swaps the locale segment and keeps the rest of the path", () => {
    expect(switchLocalePath("/th/login", "en")).toBe("/en/login");
    expect(switchLocalePath("/en/a/some-article", "th")).toBe("/th/a/some-article");
    expect(switchLocalePath("/th", "en")).toBe("/en");
  });

  it("leaves a path without a locale segment as it is (the cookie carries the language there)", () => {
    expect(switchLocalePath("/admin", "en")).toBe("/admin");
    expect(switchLocalePath("/", "en")).toBe("/");
  });
});

describe("localeCookie", () => {
  it("builds a one-year, site-wide, Lax cookie", () => {
    expect(localeCookie("en")).toBe("NEXT_LOCALE=en; Path=/; Max-Age=31536000; SameSite=Lax");
  });
});
```

`src/features/auth/_internal/login-helpers.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { loginErrorKey, safeCallbackPath } from "./login-helpers";

describe("safeCallbackPath", () => {
  it("keeps an internal path", () => {
    expect(safeCallbackPath("/admin", "th")).toBe("/admin");
    expect(safeCallbackPath("/en/account?tab=x", "th")).toBe("/en/account?tab=x");
  });

  it("refuses external, protocol-relative and missing targets, falling back to the account page", () => {
    expect(safeCallbackPath("https://evil.example/x", "en")).toBe("/en/account");
    expect(safeCallbackPath("//evil.example", "en")).toBe("/en/account");
    expect(safeCallbackPath("/\\evil.example", "en")).toBe("/en/account");
    expect(safeCallbackPath(undefined, "th")).toBe("/th/account");
  });
});

describe("loginErrorKey", () => {
  it("maps better-auth's error codes to messages, case-insensitively", () => {
    expect(loginErrorKey("INVALID_TOKEN")).toBe("auth.error.linkInvalid");
    expect(loginErrorKey("expired_token")).toBe("auth.error.linkInvalid");
    expect(loginErrorKey("ACCOUNT_DISABLED")).toBe("auth.error.disabled");
    expect(loginErrorKey("failed_to_create_session")).toBe("auth.error.disabled");
    expect(loginErrorKey("unable_to_create_session")).toBe("auth.error.disabled");
    expect(loginErrorKey("account_not_linked")).toBe("auth.error.notLinked");
    expect(loginErrorKey("email_not_found")).toBe("auth.error.noEmail");
    expect(loginErrorKey("EMAIL_UNAVAILABLE")).toBe("auth.error.unavailable");
    expect(loginErrorKey("something_new")).toBe("auth.error.generic");
  });
});
```

Run: `npx vitest run src/shared/lib/i18n/switch-locale.test.ts src/features/auth/_internal/login-helpers.test.ts`
Expected: FAIL (modules missing).

- [ ] **Step 2: Write the helpers**

`src/shared/lib/i18n/switch-locale.ts`:

```ts
import { isLocale, LOCALE_COOKIE, type Locale } from "./config";

/** The same page in another language: the first segment is swapped when it is a locale; other paths stay as they are. */
export function switchLocalePath(pathname: string, target: Locale): string {
  const segments = pathname.split("/");
  if (segments.length > 1 && isLocale(segments[1])) {
    segments[1] = target;
    return segments.join("/");
  }
  return pathname;
}

/** document.cookie value that remembers the language for `/` and /admin (spec §6). */
export function localeCookie(locale: Locale): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
```

`src/features/auth/_internal/login-helpers.ts`:

```ts
import type { Locale } from "@/shared/lib/i18n/config";

/** Where to go after signing in. Only same-site paths are accepted, so the login page cannot be used as an open redirect. */
export function safeCallbackPath(raw: string | undefined | null, locale: Locale): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\")) return raw;
  return `/${locale}/account`;
}

const ERROR_KEYS: Record<string, string> = {
  invalid_token: "auth.error.linkInvalid",
  expired_token: "auth.error.linkInvalid",
  account_disabled: "auth.error.disabled",
  failed_to_create_session: "auth.error.disabled",
  unable_to_create_session: "auth.error.disabled",
  account_not_linked: "auth.error.notLinked",
  email_not_found: "auth.error.noEmail",
  email_unavailable: "auth.error.unavailable",
};

/** The message for a better-auth error code (from `?error=` after a redirect, or from a client call). */
export function loginErrorKey(code: string): string {
  return ERROR_KEYS[code.toLowerCase()] ?? "auth.error.generic";
}
```

Add to `src/features/auth/server.ts`:

```ts
export { loginErrorKey, safeCallbackPath } from "./_internal/login-helpers";
```

Run the two test files.
Expected: PASS, 3 switch-locale and 3 login-helpers tests.

- [ ] **Step 3: Messages**

`src/shared/lib/i18n/messages/auth.ts`:

```ts
import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "auth.login.title": { th: "เข้าสู่ระบบ", en: "Sign in" },
  "auth.login.sub": {
    th: "เข้าสู่ระบบเพื่อจัดการบัญชีและติดตามคำถามของคุณ",
    en: "Sign in to manage your account and follow your questions.",
  },
  "auth.microsoft": { th: "เข้าสู่ระบบด้วย Microsoft 365", en: "Sign in with Microsoft 365" },
  "auth.or": { th: "หรือ", en: "or" },
  "auth.email.label": { th: "อีเมล", en: "Email" },
  "auth.email.placeholder": { th: "name@example.com", en: "name@example.com" },
  "auth.email.submit": { th: "ส่งลิงก์เข้าสู่ระบบ", en: "Email me a sign-in link" },
  "auth.email.sending": { th: "กำลังส่ง…", en: "Sending…" },
  "auth.email.hint": {
    th: "เราจะส่งลิงก์ที่ใช้ได้ครั้งเดียวไปที่อีเมลนี้ ไม่ต้องใช้รหัสผ่าน",
    en: "We will email you a one-time link. No password needed.",
  },
  "auth.email.sentTitle": { th: "ตรวจกล่องอีเมลของคุณ", en: "Check your email" },
  "auth.email.sentBody": {
    th: "ถ้าอีเมล {email} ใช้ลิงก์เข้าสู่ระบบได้ คุณจะได้รับลิงก์ภายในไม่กี่นาที ลิงก์หมดอายุใน 15 นาที",
    en: "If {email} can sign in with a link, it will arrive within a few minutes. The link expires in 15 minutes.",
  },
  "auth.email.sentRetry": {
    th: "ไม่ได้รับอีเมล? ตรวจในโฟลเดอร์สแปม หรือขอลิงก์ใหม่",
    en: "Nothing arrived? Check your spam folder, or ask for a new link.",
  },
  "auth.email.again": { th: "ใช้อีเมลอื่นหรือขอลิงก์ใหม่", en: "Use another email or ask again" },
  "auth.staffNote": {
    th: "เจ้าหน้าที่ของจุฬาฯ กรุณาเข้าสู่ระบบด้วย Microsoft 365",
    en: "Chula staff: please sign in with Microsoft 365.",
  },
  "auth.password.toggle": { th: "ผู้ดูแลระบบ: เข้าสู่ระบบด้วยรหัสผ่าน", en: "Administrators: sign in with a password" },
  "auth.password.label": { th: "รหัสผ่าน", en: "Password" },
  "auth.password.submit": { th: "เข้าสู่ระบบ", en: "Sign in" },
  "auth.password.invalid": { th: "อีเมลหรือรหัสผ่านไม่ถูกต้อง", en: "Wrong email or password." },
  "auth.backHome": { th: "กลับหน้าแรก", en: "Back to the home page" },
  "auth.error.linkInvalid": {
    th: "ลิงก์นี้ใช้ไปแล้วหรือหมดอายุ กรุณาขอลิงก์ใหม่",
    en: "This link was already used or has expired. Please ask for a new one.",
  },
  "auth.error.disabled": {
    th: "บัญชีนี้ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแลระบบ",
    en: "This account is disabled. Please contact an administrator.",
  },
  "auth.error.notLinked": {
    th: "ไม่สามารถเชื่อมบัญชี Microsoft นี้กับบัญชีในระบบได้ กรุณาติดต่อผู้ดูแลระบบ",
    en: "This Microsoft account could not be linked to your account. Please contact an administrator.",
  },
  "auth.error.noEmail": {
    th: "บัญชี Microsoft นี้ไม่มีอีเมล กรุณาติดต่อผู้ดูแลระบบ",
    en: "This Microsoft account has no email address. Please contact an administrator.",
  },
  "auth.error.unavailable": {
    th: "ระบบส่งอีเมลขัดข้องชั่วคราว กรุณาลองใหม่ในอีกสักครู่",
    en: "Email is temporarily unavailable. Please try again in a moment.",
  },
  "auth.error.tooMany": {
    th: "ขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่",
    en: "Too many attempts. Please wait a moment and try again.",
  },
  "auth.error.generic": { th: "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่", en: "Sign-in failed. Please try again." },
  "brand.wordmark": { th: "U-FAQ", en: "U-FAQ" },
};
```

In `src/shared/lib/i18n/messages.ts`, import and spread it: `...core, ...email, ...auth,`.

- [ ] **Step 4: Shared components**

`src/shared/components/brand-mark.tsx`:

```tsx
"use client";

import { useT } from "@/shared/lib/i18n/client";

/**
 * The brand in the page header. A wordmark until the owner supplies the Chula logo (plan decision 10): when the SVG
 * arrives, only this component changes.
 */
export function BrandMark() {
  const t = useT();
  return (
    <span className="flex items-center gap-3" data-testid="brand-mark">
      <span className="grid size-10 place-items-center rounded-[11px] bg-brand-deep text-[15px] font-bold text-on-brand" aria-hidden>
        U
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-[17px] font-bold text-ink">{t("brand.wordmark")}</span>
        <span className="text-[12.5px] text-ink-muted">{t("site.name")}</span>
      </span>
    </span>
  );
}
```

`src/shared/components/language-switcher.tsx`:

```tsx
"use client";

import { usePathname } from "next/navigation";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { localeCookie, switchLocalePath } from "@/shared/lib/i18n/switch-locale";

/** Switches to the same page in the other language and remembers the choice in NEXT_LOCALE. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useT();
  const target = locale === "th" ? "en" : "th";

  const go = () => {
    document.cookie = localeCookie(target);
    window.location.assign(switchLocalePath(pathname, target) + window.location.search);
  };

  return (
    <button
      type="button"
      onClick={go}
      lang={target}
      className={
        className ??
        "flex h-9 items-center rounded-[10px] bg-soft px-3 text-[13px] font-semibold text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
      }
    >
      {t(`lang.${target}`)}
    </button>
  );
}
```

`src/shared/components/auth-card.tsx`:

```tsx
"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { BrandMark } from "./brand-mark";
import { LanguageSwitcher } from "./language-switcher";

/** The centred card of the login and account pages, on Liyon's `.auth.auth-solo` page background. */
export function AuthCard({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="auth auth-solo">
      <section className="flex w-full max-w-[480px] flex-col gap-6 rounded-[16px] bg-surface px-6 pb-7 pt-7 text-ink shadow-[var(--shadow-float)] sm:px-9">
        <header className="flex items-center justify-between gap-3">
          <BrandMark />
          <LanguageSwitcher />
        </header>
        <div className="flex flex-col gap-1">
          <h1 className="text-[26px] font-bold">{title}</h1>
          {sub ? <p className="text-[14.5px] text-ink-muted">{sub}</p> : null}
        </div>
        {children}
        <footer className="text-[13.5px]">
          <Link href={`/${locale}`} className="font-semibold text-brand-ink hover:underline">
            {t("auth.backHome")}
          </Link>
        </footer>
      </section>
    </div>
  );
}
```

`AuthCard` is a client component under `shared/components`. Its parts use `useT`, and it imports nothing from `features`.

- [ ] **Step 5: The auth client and the login components**

`src/features/auth/auth-client.ts`:

```ts
"use client";

import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields, magicLinkClient } from "better-auth/client/plugins";
import type { auth } from "./_internal/auth";

/** The browser's better-auth client (same origin, /api/auth). The `auth` import is type-only: no server code reaches the bundle. */
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>(), magicLinkClient()],
});
```

`src/features/auth/components/microsoft-button.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

const MicrosoftLogo = (
  <svg className="size-[18px]" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#F25022" d="M1 1h10v10H1z" />
    <path fill="#7FBA00" d="M13 1h10v10H13z" />
    <path fill="#00A4EF" d="M1 13h10v10H1z" />
    <path fill="#FFB900" d="M13 13h10v10H13z" />
  </svg>
);

export function MicrosoftButton({ callbackPath, onError }: { callbackPath: string; onError: (code: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      const { error } = await authClient.signIn.social({
        provider: "microsoft",
        callbackURL: callbackPath,
        errorCallbackURL: `/${locale}/login`,
      });
      if (error) onError(error.code ?? "generic");
    } catch {
      onError("generic");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={busy}
      className="flex h-12 items-center justify-center gap-2.5 rounded-[12px] border border-line bg-surface px-5 text-[15px] font-bold text-ink hover:bg-soft disabled:opacity-60"
    >
      {MicrosoftLogo}
      {t("auth.microsoft")}
    </button>
  );
}
```

`src/features/auth/components/magic-link-form.tsx`:

```tsx
"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

const FIELD =
  "h-11 w-full rounded-[10px] border border-transparent bg-soft px-3.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface";
const SUBMIT =
  "flex h-12 items-center justify-center rounded-[12px] bg-brand-deep px-6 text-[15.5px] font-bold text-on-brand shadow-[var(--shadow-btn)] hover:brightness-110 disabled:opacity-60";

export function MagicLinkForm({ callbackPath, onError }: { callbackPath: string; onError: (code: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState("sending");
    try {
      const { error } = await authClient.signIn.magicLink({
        email: email.trim(),
        callbackURL: callbackPath,
        errorCallbackURL: `/${locale}/login`,
      });
      if (error) {
        onError(error.status === 429 ? "too_many" : (error.code ?? "generic"));
        setState("idle");
        return;
      }
      setState("sent");
    } catch {
      onError("generic");
      setState("idle");
    }
  };

  if (state === "sent") {
    return (
      <div className="flex flex-col gap-2 rounded-[12px] bg-soft px-4 py-4" role="status" data-testid="magic-link-sent">
        <p className="text-[16px] font-bold">{t("auth.email.sentTitle")}</p>
        <p className="text-[14px] text-ink-2">{t("auth.email.sentBody", { email: email.trim() })}</p>
        <p className="text-[13.5px] text-ink-muted">{t("auth.email.sentRetry")}</p>
        <button type="button" onClick={() => setState("idle")} className="self-start text-[13.5px] font-semibold text-brand-ink hover:underline">
          {t("auth.email.again")}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold">
        {t("auth.email.label")}
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t("auth.email.placeholder")}
          className={FIELD}
        />
      </label>
      <p className="text-[13px] text-ink-muted">{t("auth.email.hint")}</p>
      <button type="submit" disabled={state === "sending"} className={SUBMIT}>
        {state === "sending" ? t("auth.email.sending") : t("auth.email.submit")}
      </button>
    </form>
  );
}
```

`src/features/auth/components/password-form.tsx`:

```tsx
"use client";

import { useState, type FormEvent } from "react";
import { useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

const FIELD =
  "h-11 w-full rounded-[10px] border border-transparent bg-soft px-3.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface";

/** Email + password: only for accounts made by `npm run admin:create` (there is no sign-up or reset page). */
export function PasswordForm({ callbackPath, onError }: { callbackPath: string; onError: (code: string) => void }) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setInvalid(false);
    try {
      const { error } = await authClient.signIn.email({ email: email.trim(), password, callbackURL: callbackPath });
      if (!error) {
        window.location.assign(callbackPath);
        return;
      }
      if (error.status === 401) setInvalid(true);
      else onError(error.status === 429 ? "too_many" : (error.code ?? "generic"));
    } catch {
      onError("generic");
    }
    setBusy(false);
  };

  return (
    <details className="rounded-[12px] bg-soft px-4 py-3" data-testid="password-login">
      <summary className="cursor-pointer text-[13.5px] font-semibold text-ink-2">{t("auth.password.toggle")}</summary>
      <form onSubmit={(event) => void submit(event)} className="mt-3 flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold">
          {t("auth.email.label")}
          <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold">
          {t("auth.password.label")}
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={FIELD}
          />
        </label>
        {invalid ? (
          <p className="text-[13.5px] font-semibold text-[var(--tone-red-ink)]" role="alert">
            {t("auth.password.invalid")}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="flex h-11 items-center justify-center rounded-[12px] bg-ink px-5 text-[15px] font-bold text-surface hover:brightness-110 disabled:opacity-60"
        >
          {t("auth.password.submit")}
        </button>
      </form>
    </details>
  );
}
```

`src/features/auth/components/login-card.tsx`:

```tsx
"use client";

import { useState } from "react";
import { AuthCard } from "@/shared/components/auth-card";
import { useT } from "@/shared/lib/i18n/client";
import { loginErrorKey } from "../_internal/login-helpers";
import { MagicLinkForm } from "./magic-link-form";
import { MicrosoftButton } from "./microsoft-button";
import { PasswordForm } from "./password-form";

export interface LoginCardProps {
  microsoftEnabled: boolean;
  callbackPath: string;
  /** `?error=` from a redirect after a failed link or Microsoft sign-in */
  initialError: string | null;
}

/** Spec §9: the Microsoft 365 button and the email-link form; the password form is folded away for the backup admin. */
export function LoginCard({ microsoftEnabled, callbackPath, initialError }: LoginCardProps) {
  const t = useT();
  const [error, setError] = useState<string | null>(initialError);
  const message = error ? t(error === "too_many" ? "auth.error.tooMany" : loginErrorKey(error)) : null;

  return (
    <AuthCard title={t("auth.login.title")} sub={t("auth.login.sub")}>
      {message ? (
        <p className="rounded-[10px] bg-[var(--tone-red-bg)] px-3.5 py-3 text-[14px] font-semibold text-[var(--tone-red-ink)]" role="alert">
          {message}
        </p>
      ) : null}

      {microsoftEnabled ? (
        <>
          <MicrosoftButton callbackPath={callbackPath} onError={setError} />
          <p className="text-[13px] text-ink-muted">{t("auth.staffNote")}</p>
          <div className="flex items-center gap-3 text-[12.5px] text-ink-muted">
            <span className="h-px flex-1 bg-line" aria-hidden />
            {t("auth.or")}
            <span className="h-px flex-1 bg-line" aria-hidden />
          </div>
        </>
      ) : null}

      <MagicLinkForm callbackPath={callbackPath} onError={setError} />
      <PasswordForm callbackPath={callbackPath} onError={setError} />
    </AuthCard>
  );
}
```

`login-card.tsx` imports `../_internal/login-helpers`. That is allowed because it stays inside the same feature, and `login-helpers.ts` is pure (it has no `server-only` import).

`src/features/auth/index.ts`:

```ts
/** The client-safe face of the auth feature. */
export { authClient } from "./auth-client";
export { LoginCard, type LoginCardProps } from "./components/login-card";
```

- [ ] **Step 6: The page**

`src/app/[locale]/login/page.tsx`:

```tsx
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LoginCard } from "@/features/auth";
import { getCurrentUser, isMicrosoftEnabled, safeCallbackPath } from "@/features/auth/server";
import { isLocale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "auth.login.title")} · ${translate(locale, "site.name")}` };
}

/** Spec §9: one login page for every role. A signed-in visitor goes straight on to where they were heading. */
export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const query = await searchParams;
  const callbackPath = safeCallbackPath(first(query.callbackURL), locale);

  if (await getCurrentUser()) redirect(callbackPath);

  return <LoginCard microsoftEnabled={isMicrosoftEnabled()} callbackPath={callbackPath} initialError={first(query.error) ?? null} />;
}
```

- [ ] **Step 7: Verify**

Run: `npm run check`
Expected: clean. The unit total grows by 6 (3 switch-locale, 3 login-helpers).

Start `npx next dev -p 3010` in the background. Then:

```bash
curl -s http://localhost:3010/th/login | grep -o 'ส่งลิงก์เข้าสู่ระบบ' | head -1
curl -s http://localhost:3010/en/login | grep -o 'Email me a sign-in link' | head -1
curl -s http://localhost:3010/th/login | grep -c 'Microsoft 365'
curl -s 'http://localhost:3010/th/login?error=INVALID_TOKEN' | grep -o 'ลิงก์นี้ใช้ไปแล้วหรือหมดอายุ' | head -1
```

Expected:
1. The Thai submit label prints.
2. The English submit label prints.
3. The count is `0`, because `ENTRA_*` are empty in `.env`, so there is no Microsoft button and no staff note.
4. The error message prints.

Stop the dev server.

- [ ] **Step 8: Commit**

```bash
git add src/shared/lib/i18n src/shared/components src/features/auth "src/app/[locale]/login"
git commit -m "feat(auth): login page with Microsoft 365, email link and admin password"
```

---

### Task 7: Account page

**Files:**
- Create: `src/features/auth/components/account-panel.tsx`
- Create: `src/shared/lib/i18n/messages/account.ts`
- Create: `src/app/[locale]/account/page.tsx`
- Modify: `src/features/auth/index.ts`, `src/shared/lib/i18n/messages.ts`

**Interfaces:**
- Consumes: `getCurrentUser` (server), `authClient`, `PATCH /api/v1/account`, better-auth `POST /api/auth/delete-user` and `/sign-out`
- Produces: the page `/[locale]/account`, and `<AccountPanel user locale>` from `@/features/auth`

- [ ] **Step 1: Messages**

`src/shared/lib/i18n/messages/account.ts`:

```ts
import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "account.title": { th: "บัญชีของฉัน", en: "My account" },
  "account.sub": { th: "ชื่อ ภาษา และการออกจากระบบ", en: "Your name, language and sign-out" },
  "account.email": { th: "อีเมล", en: "Email" },
  "account.role": { th: "บทบาท", en: "Role" },
  "account.role.USER": { th: "ผู้ใช้ทั่วไป", en: "User" },
  "account.role.STAFF": { th: "เจ้าหน้าที่", en: "Staff" },
  "account.role.ADMIN": { th: "ผู้ดูแลระบบ", en: "Administrator" },
  "account.name": { th: "ชื่อที่แสดง", en: "Display name" },
  "account.save": { th: "บันทึก", en: "Save" },
  "account.saved": { th: "บันทึกแล้ว", en: "Saved" },
  "account.saveFailed": { th: "บันทึกไม่สำเร็จ กรุณาลองใหม่", en: "Could not save. Please try again." },
  "account.language": { th: "ภาษา", en: "Language" },
  "account.admin": { th: "ไปหน้าหลังบ้าน", en: "Go to the admin area" },
  "account.signOut": { th: "ออกจากระบบ", en: "Sign out" },
  "account.delete": { th: "ลบบัญชี", en: "Delete account" },
  "account.delete.warning": {
    th: "การลบบัญชีจะลบข้อมูลบัญชีและการเข้าสู่ระบบทั้งหมดของคุณทันที",
    en: "Deleting your account removes your account and every sign-in right away.",
  },
  "account.delete.understand": {
    th: "ฉันเข้าใจว่าการลบบัญชีย้อนกลับไม่ได้",
    en: "I understand that deleting my account cannot be undone",
  },
  "account.delete.confirm": { th: "ยืนยันการลบบัญชี", en: "Delete my account" },
  "account.delete.cancel": { th: "ยกเลิก", en: "Cancel" },
  "account.delete.reauth": {
    th: "เพื่อความปลอดภัย กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่ก่อนลบบัญชี",
    en: "For your security, sign out and sign in again before deleting your account.",
  },
  "account.delete.lastAdmin": {
    th: "คุณเป็นผู้ดูแลระบบคนสุดท้าย จึงลบบัญชีไม่ได้ กรุณาเพิ่มผู้ดูแลระบบคนอื่นก่อน",
    en: "You are the last administrator, so you cannot delete your account. Add another administrator first.",
  },
  "account.delete.failed": { th: "ลบบัญชีไม่สำเร็จ กรุณาลองใหม่", en: "Could not delete the account. Please try again." },
};
```

Spread it in `messages.ts`: `...core, ...email, ...auth, ...account,`.

- [ ] **Step 2: The panel**

`src/features/auth/components/account-panel.tsx`:

```tsx
"use client";

import { useState, type FormEvent } from "react";
import { AuthCard } from "@/shared/components/auth-card";
import { LOCALES, type Locale } from "@/shared/lib/i18n/config";
import { useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

export interface AccountPanelUser {
  name: string;
  email: string;
  role: "USER" | "STAFF" | "ADMIN";
  locale: Locale;
}

const FIELD =
  "h-11 w-full rounded-[10px] border border-transparent bg-soft px-3.5 text-[15px] text-ink outline-none focus:border-brand focus:bg-surface";
const BUTTON = "flex h-11 items-center justify-center rounded-[12px] px-5 text-[15px] font-bold disabled:opacity-60";

async function patchAccount(body: { name?: string; locale?: Locale }): Promise<boolean> {
  const res = await fetch("/api/v1/account", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.ok;
}

/** Spec §9: name, language, sign out, delete account. Staff also get a link to /admin. */
export function AccountPanel({ user, locale }: { user: AccountPanelUser; locale: Locale }) {
  const t = useT();
  const [name, setName] = useState(user.name);
  const [nameState, setNameState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [confirming, setConfirming] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    setNameState("saving");
    setNameState((await patchAccount({ name })) ? "saved" : "failed");
  };

  const changeLanguage = async (next: Locale) => {
    if (next === user.locale) return;
    if (await patchAccount({ locale: next })) window.location.assign(`/${next}/account`);
    else setNameState("failed");
  };

  const signOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      window.location.assign(`/${locale}`);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const { error } = await authClient.deleteUser({ callbackURL: `/${locale}` });
      if (!error) {
        window.location.assign(`/${locale}`);
        return;
      }
      setDeleteError(
        error.code === "LAST_ADMIN"
          ? "account.delete.lastAdmin"
          : error.code === "SESSION_EXPIRED"
            ? "account.delete.reauth"
            : "account.delete.failed",
      );
    } catch {
      setDeleteError("account.delete.failed");
    }
    setDeleting(false);
  };

  return (
    <AuthCard title={t("account.title")} sub={t("account.sub")}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-[12px] bg-soft px-4 py-3 text-[14px]">
        <dt className="text-ink-muted">{t("account.email")}</dt>
        <dd className="font-semibold break-all" data-testid="account-email">
          {user.email}
        </dd>
        <dt className="text-ink-muted">{t("account.role")}</dt>
        <dd className="font-semibold">{t(`account.role.${user.role}`)}</dd>
      </dl>

      <form onSubmit={(event) => void saveName(event)} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold">
          {t("account.name")}
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} className={FIELD} />
        </label>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={nameState === "saving"} className={`${BUTTON} bg-brand-deep text-on-brand`}>
            {t("account.save")}
          </button>
          <span role="status" className="text-[13.5px] text-ink-muted">
            {nameState === "saved" ? t("account.saved") : nameState === "failed" ? t("account.saveFailed") : ""}
          </span>
        </div>
      </form>

      <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold">
        {t("account.language")}
        <select value={user.locale} onChange={(e) => void changeLanguage(e.target.value as Locale)} className={FIELD}>
          {LOCALES.map((option) => (
            <option key={option} value={option}>
              {t(`lang.${option}`)}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-wrap gap-3">
        {user.role !== "USER" ? (
          <a href="/admin" className={`${BUTTON} bg-soft text-brand-ink`}>
            {t("account.admin")}
          </a>
        ) : null}
        <button type="button" onClick={() => void signOut()} className={`${BUTTON} bg-soft text-ink`}>
          {t("account.signOut")}
        </button>
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-5">
        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className={`${BUTTON} self-start border border-[var(--tone-red-ink)] text-[var(--tone-red-ink)]`}
          >
            {t("account.delete")}
          </button>
        ) : (
          <div className="flex flex-col gap-3 rounded-[12px] bg-[var(--tone-red-bg)] px-4 py-4" data-testid="delete-confirm">
            <p className="text-[14px] font-semibold text-[var(--tone-red-ink)]">{t("account.delete.warning")}</p>
            <label className="flex items-center gap-2 text-[14px]">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
              {t("account.delete.understand")}
            </label>
            {deleteError ? (
              <p role="alert" className="text-[13.5px] font-semibold text-[var(--tone-red-ink)]">
                {t(deleteError)}
              </p>
            ) : null}
            <div className="flex gap-3">
              <button
                type="button"
                disabled={!understood || deleting}
                onClick={() => void deleteAccount()}
                className={`${BUTTON} bg-[var(--tone-red-ink)] text-white`}
              >
                {t("account.delete.confirm")}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={`${BUTTON} bg-surface text-ink`}>
                {t("account.delete.cancel")}
              </button>
            </div>
          </div>
        )}
      </div>
    </AuthCard>
  );
}
```

White text on `--tone-red-ink` (#B91C1C light) is about 6.5:1. In dark mode, Liyon sets `--tone-red-ink` to a light red (#F79A92). White on it is too low, so dark mode uses dark text on the button: replace `text-white` with `text-white dark:text-[#1a0b0b]`.

Add to `src/features/auth/index.ts`:

```ts
export { AccountPanel, type AccountPanelUser } from "./components/account-panel";
```

- [ ] **Step 3: The page**

`src/app/[locale]/account/page.tsx`:

```tsx
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccountPanel } from "@/features/auth";
import { getCurrentUser } from "@/features/auth/server";
import { isLocale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: `${translate(locale, "account.title")} · ${translate(locale, "site.name")}` };
}

export default async function AccountPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent(`/${locale}/account`)}`);

  return <AccountPanel user={{ name: user.name, email: user.email, role: user.role, locale: user.locale }} locale={locale} />;
}
```

- [ ] **Step 4: Verify**

Run: `npm run check`
Expected: clean; the message-completeness test covers the new keys.

Start `npx next dev -p 3010` in the background. Then:

```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://localhost:3010/th/account
```

Expected: `307 http://localhost:3010/th/login?callbackURL=%2Fth%2Faccount`. Next may print the status as 303 or 307; any 30x status pointing at that login URL is correct.

Sign in as the dev admin from Task 5 with curl, then open the account page with the session cookie:

```bash
curl -s -c /tmp/ufaq-cookies -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3010/api/auth/sign-in/email \
  -H 'content-type: application/json' -H 'origin: http://localhost:3000' \
  -d '{"email":"admin@example.com","password":"dev-admin-password-123"}'
curl -s -b /tmp/ufaq-cookies http://localhost:3010/th/account | grep -o 'admin@example.com' | head -1
rm -f /tmp/ufaq-cookies
```

Expected: `200`, then `admin@example.com`.

Stop the dev server.

- [ ] **Step 5: Commit**

```bash
git add src/features/auth src/shared/lib/i18n "src/app/[locale]/account"
git commit -m "feat(auth): account page with name, language, sign-out and account deletion"
```

---

### Task 8: The `/admin` area: its own root layout and access check

**Files:**
- Create: `src/shared/lib/i18n/server.ts`
- Create: `src/app/admin/layout.tsx`, `src/app/admin/page.tsx`
- Create: `src/features/auth/components/admin-header.tsx`
- Create: `src/shared/lib/i18n/messages/admin.ts`
- Modify: `src/features/auth/index.ts`, `src/shared/lib/i18n/messages.ts`

**Interfaces:**
- Consumes: `getCurrentUser`, `authorize`, `STAFF_ROLES` (server), `authClient`, `fontVariables`, `ThemeProvider`, `BrandMark`, `LanguageSwitcher`
- Produces:
  - `getCookieLocale(): Promise<Locale>` from `@/shared/lib/i18n/server`. It reads `NEXT_LOCALE` and returns `th` when the cookie is absent.
  - The `/admin` root layout. It sends anonymous visitors to the login page, and USER accounts see a "no access" page. Plan 1C adds pages under it.
  - `<AdminHeader user />` from `@/features/auth`.

- [ ] **Step 1: Messages and the cookie locale**

`src/shared/lib/i18n/messages/admin.ts`:

```ts
import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "admin.title": { th: "หลังบ้าน", en: "Admin" },
  "admin.welcome": { th: "สวัสดี {name}", en: "Hello, {name}" },
  "admin.welcomeSub": {
    th: "จากที่นี่ เจ้าหน้าที่จะจัดการหมวดหมู่ บทความ และผู้ใช้",
    en: "From here, staff manage categories, articles and users.",
  },
  "admin.account": { th: "บัญชีของฉัน", en: "My account" },
  "admin.portal": { th: "ไปหน้า Portal", en: "Open the Portal" },
  "admin.forbidden.title": { th: "ไม่มีสิทธิ์เข้าหน้านี้", en: "You cannot open this page" },
  "admin.forbidden.body": {
    th: "หน้าหลังบ้านสำหรับเจ้าหน้าที่เท่านั้น ถ้าคุณเป็นเจ้าหน้าที่ กรุณาขอให้ผู้ดูแลระบบเพิ่มอีเมลของคุณ",
    en: "The admin area is for staff only. If you are staff, ask an administrator to add your email.",
  },
};
```

Spread it in `messages.ts` after `account`.

`src/shared/lib/i18n/server.ts`:

```ts
import "server-only";
import { cookies } from "next/headers";
import { asLocale, LOCALE_COOKIE, type Locale } from "./config";

/** The language of pages without a locale in the URL (/admin): the NEXT_LOCALE cookie, else Thai (spec §6). */
export async function getCookieLocale(): Promise<Locale> {
  return asLocale((await cookies()).get(LOCALE_COOKIE)?.value);
}
```

- [ ] **Step 2: The admin header**

`src/features/auth/components/admin-header.tsx`:

```tsx
"use client";

import { BrandMark } from "@/shared/components/brand-mark";
import { LanguageSwitcher } from "@/shared/components/language-switcher";
import { useLocale, useT } from "@/shared/lib/i18n/client";
import { authClient } from "../auth-client";

export function AdminHeader({ user }: { user: { name: string; role: "USER" | "STAFF" | "ADMIN" } }) {
  const t = useT();
  const locale = useLocale();

  const signOut = async () => {
    try {
      await authClient.signOut();
    } finally {
      window.location.assign(`/${locale}`);
    }
  };

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-6 py-3">
      <div className="flex items-center gap-4">
        <BrandMark />
        <span className="rounded-[8px] bg-soft px-2.5 py-1 text-[13px] font-semibold text-brand-ink">{t("admin.title")}</span>
      </div>
      <nav className="flex items-center gap-2 text-[13.5px] font-semibold">
        <span className="px-2 text-ink-2">
          {user.name} · {t(`account.role.${user.role}`)}
        </span>
        <a href={`/${locale}`} className="rounded-[10px] px-3 py-2 text-ink-2 hover:bg-soft">
          {t("admin.portal")}
        </a>
        <a href={`/${locale}/account`} className="rounded-[10px] px-3 py-2 text-ink-2 hover:bg-soft">
          {t("admin.account")}
        </a>
        <LanguageSwitcher />
        <button type="button" onClick={() => void signOut()} className="rounded-[10px] px-3 py-2 text-ink-2 hover:bg-soft">
          {t("account.signOut")}
        </button>
      </nav>
    </header>
  );
}
```

Add to `src/features/auth/index.ts`:

```ts
export { AdminHeader } from "./components/admin-header";
```

- [ ] **Step 3: The root layout and the page**

`src/app/admin/layout.tsx`:

```tsx
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import "../globals.css";
import { AdminHeader } from "@/features/auth";
import { authorize, getCurrentUser, STAFF_ROLES } from "@/features/auth/server";
import { ThemeProvider } from "@/shared/components/theme-provider";
import { fontVariables } from "@/shared/lib/fonts";
import { I18nProvider } from "@/shared/lib/i18n/client";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getCookieLocale();
  return { title: `${translate(locale, "admin.title")} · ${translate(locale, "site.name")}`, robots: { index: false } };
}

/**
 * The root layout of /admin (there is no app/layout.tsx; the Portal's root is [locale]/layout.tsx). The language comes
 * from the NEXT_LOCALE cookie. Access: STAFF and ADMIN (spec §5). This check hides the pages; every /api/v1/admin route
 * checks again with requireRole, which is what protects the data.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const locale = await getCookieLocale();
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login?callbackURL=${encodeURIComponent("/admin")}`);
  const allowed = authorize(user, STAFF_ROLES).ok;

  return (
    <html lang={locale} data-palette="chula-pink" suppressHydrationWarning>
      <body className={`${fontVariables} min-h-screen bg-bg-light font-sans text-ink antialiased`}>
        <ThemeProvider>
          <I18nProvider locale={locale}>
            {allowed ? (
              <>
                <AdminHeader user={{ name: user.name, role: user.role }} />
                <main className="mx-auto w-full max-w-6xl px-6 py-8">{children}</main>
              </>
            ) : (
              <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 px-6" data-testid="admin-forbidden">
                <h1 className="text-[24px] font-bold">{translate(locale, "admin.forbidden.title")}</h1>
                <p className="text-ink-2">{translate(locale, "admin.forbidden.body")}</p>
                <a href={`/${locale}`} className="font-semibold text-brand-ink hover:underline">
                  {translate(locale, "auth.backHome")}
                </a>
              </main>
            )}
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
```

`src/app/admin/page.tsx`:

```tsx
import { getCurrentUser } from "@/features/auth/server";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { translate } from "@/shared/lib/i18n/translate";

/** The admin home. Plan 1C adds the article and category pages beside it. */
export default async function AdminHomePage() {
  const locale = await getCookieLocale();
  const user = await getCurrentUser();
  return (
    <section className="flex flex-col gap-2 rounded-[16px] bg-surface px-6 py-6">
      <h1 className="text-[26px] font-bold">{translate(locale, "admin.welcome", { name: user?.name ?? "" })}</h1>
      <p className="text-ink-2">{translate(locale, "admin.welcomeSub")}</p>
    </section>
  );
}
```

- [ ] **Step 3b: Check that the second root layout builds**

Next 16 supports several root layouts when `app/layout.tsx` does not exist. Read `node_modules/next/dist/docs/` for "root layout" or "multiple root layouts" before running, as `AGENTS.md` requires. If the build refuses the layout, report the error and stop: do not restructure the routes on your own.

- [ ] **Step 4: Verify**

Run: `npm run check`
Expected: clean.

Run: `npx next build`
Expected: the build succeeds. It needs the real `.env` for `BETTER_AUTH_SECRET`; the dev `.env` has one.

Start `npx next dev -p 3010` in the background. Then:

```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://localhost:3010/admin
curl -s -c /tmp/ufaq-cookies -o /dev/null -X POST http://localhost:3010/api/auth/sign-in/email \
  -H 'content-type: application/json' -H 'origin: http://localhost:3000' \
  -d '{"email":"admin@example.com","password":"dev-admin-password-123"}'
curl -s -b /tmp/ufaq-cookies http://localhost:3010/admin | grep -o 'Dev Admin' | head -1
rm -f /tmp/ufaq-cookies
```

Expected:
1. A 30x status pointing at `/th/login?callbackURL=%2Fadmin`.
2. `Dev Admin`, the name given in Task 5.

Stop the dev server.

- [ ] **Step 5: Commit**

```bash
git add src/shared/lib/i18n src/features/auth src/app/admin
git commit -m "feat(admin): admin root layout with the staff access check"
```

---

### Task 9: End-to-end test: email link, account page, account deletion

**Files:**
- Create: `playwright.config.ts`, `e2e/global-setup.ts`, `e2e/mailpit.ts`, `e2e/auth.spec.ts`
- Modify: `next.config.ts`, `package.json`, `.gitignore`, `eslint.config.mjs` (only if lint needs to ignore `playwright-report/`), `README.md`

**Interfaces:**
- Consumes: everything above
- Produces: `npm run test:e2e`. It runs against the throwaway database `ufaq_test` and Redis db 14, on port 3011.

- [ ] **Step 1: Install Playwright and point it at the installed Chrome**

```bash
npm install -D @playwright/test@^1.61.1
```

Do not run `npx playwright install`. The tests use the Google Chrome already installed at `/Applications/Google Chrome.app` (`channel: "chrome"`). If Playwright reports that the Chrome channel cannot be found, stop and report: downloading a browser needs the owner's approval.

In `next.config.ts`, let the E2E server use its own build folder:

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The E2E server (port 3011) builds into its own folder, so it can run beside a dev server on the same checkout.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
```

Append to `.gitignore`:

```
.next-e2e
playwright-report
```

In `package.json` `scripts`, add after `"test:db"`:

```json
    "test:e2e": "playwright test",
```

- [ ] **Step 2: Configuration and helpers**

`playwright.config.ts`:

```ts
import { defineConfig } from "@playwright/test";

const PORT = 3011;

/** One environment for the E2E web server and worker: the throwaway database, Redis db 14, Mailpit. Never the dev data. */
export const E2E_ENV: Record<string, string> = {
  DATABASE_URL: "postgresql://ufaq:ufaq@localhost:5433/ufaq_test",
  REDIS_URL: "redis://localhost:6380/14",
  APP_URL: `http://localhost:${PORT}`,
  BETTER_AUTH_SECRET: "e2e-only-secret-0123456789abcdef0123456",
  ENTRA_TENANT_ID: "",
  ENTRA_CLIENT_ID: "",
  ENTRA_CLIENT_SECRET: "",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1026",
  SMTP_USER: "",
  SMTP_PASS: "",
  MAIL_FROM: "U-FAQ E2E <e2e@localhost>",
  NEXT_DIST_DIR: ".next-e2e",
};

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, channel: "chrome", trace: "retain-on-failure" },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/v1/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: E2E_ENV,
  },
});
```

`e2e/global-setup.ts`:

```ts
import { execSync, spawn } from "node:child_process";
import { E2E_ENV } from "../playwright.config";

/**
 * Before the run: apply migrations to the throwaway database, then start the worker (it sends the sign-in emails) and
 * wait for "worker ready". The returned function stops the worker after the run.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const env = { ...process.env, ...E2E_ENV };
  execSync("npx prisma migrate deploy", { env, stdio: "inherit" });

  const worker = spawn("npm", ["run", "worker"], { env, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the worker did not report ready within 60s")), 60_000);
    worker.stdout.on("data", (chunk: Buffer) => {
      if (chunk.toString().includes("worker ready")) {
        clearTimeout(timer);
        resolve();
      }
    });
    worker.on("exit", (code) => reject(new Error(`the worker exited early with code ${code}`)));
  });

  return async () => {
    worker.kill("SIGINT");
    await new Promise((resolve) => worker.once("exit", resolve));
  };
}
```

`e2e/mailpit.ts`:

```ts
const MAILPIT = process.env.MAILPIT_API ?? "http://localhost:8026";

type Search = { messages: Array<{ ID: string }> };

/** Wait for the newest email to `to` and return the sign-in link in it. */
export async function waitForMagicLink(to: string, timeoutMs = 30_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as Search;
    const id = search.messages[0]?.ID;
    if (id) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text: string };
      const link = /https?:\/\/\S+\/api\/auth\/magic-link\/verify\S+/.exec(message.Text)?.[0];
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("no sign-in email arrived");
}
```

- [ ] **Step 3: The tests**

`e2e/auth.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { waitForMagicLink } from "./mailpit";

test("a visitor signs in with an email link, sees the account page and deletes the account", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto("/th/login");
  await page.getByLabel("อีเมล").fill(email);
  await page.getByRole("button", { name: "ส่งลิงก์เข้าสู่ระบบ" }).click();
  await expect(page.getByTestId("magic-link-sent")).toBeVisible();

  await page.goto(await waitForMagicLink(email));
  await expect(page).toHaveURL(/\/th\/account$/);
  await expect(page.getByTestId("account-email")).toHaveText(email);

  await page.getByRole("button", { name: "ลบบัญชี", exact: true }).click();
  await page.getByLabel("ฉันเข้าใจว่าการลบบัญชีย้อนกลับไม่ได้").check();
  await page.getByRole("button", { name: "ยืนยันการลบบัญชี" }).click();
  await expect(page).toHaveURL(/\/th$/);

  await page.goto("/th/account");
  await expect(page).toHaveURL(/\/th\/login/);
});

test("the admin area sends an anonymous visitor to the login page", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/th\/login\?callbackURL=%2Fadmin/);
});

test("the language switch moves to the same page in English", async ({ page }) => {
  await page.goto("/th/login");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/login$/);
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
});
```

- [ ] **Step 4: Run**

Docker's db, redis and mailpit must be up (`npm run db:up`).

Run: `npm run test:e2e`
Expected: 3 passed. The first run of `next dev` into `.next-e2e` takes a while.

The E2E run shares `ufaq_test` with `npm run test:db`, which truncates tables. Never run the two at the same time.

- [ ] **Step 5: Document and verify**

Add to the README Commands table:

```markdown
| `npm run test:e2e` | Browser tests on port 3011 against the throwaway database (needs `npm run db:up` and Google Chrome) |
```

Run: `npm run check`
Expected: clean. Vitest's `include` does not match `e2e/*.spec.ts`. If ESLint complains about `playwright-report/`, add it to the ignores in `eslint.config.mjs`.

Run: `npm run test:db`
Expected: 33 pass.

- [ ] **Step 6: Commit**

```bash
git add playwright.config.ts e2e next.config.ts package.json package-lock.json .gitignore README.md eslint.config.mjs
git commit -m "test(e2e): email-link sign-in, account deletion and admin redirect in Chrome"
```

(If `eslint.config.mjs` did not change, `git add` simply skips it.)

---

## After this plan

- 1C (categories and articles) adds pages under `/admin` and calls `requireRole(STAFF_ROLES, request.headers)` in every `/api/v1/admin` route. It also adds the Portal shell, which gives the login and account pages the site header.
- 1F (`/admin/users`) creates staff rows with `emailVerified: true`. It uses `wouldRemoveLastAdmin` for disabling and demoting, and revokes sessions with `(await auth.$context).internalAdapter.deleteUserSessions(userId)` when an account is disabled.
- The Chula logo replaces the wordmark in `BrandMark` once the owner supplies the SVG and its usage rules.
