import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The worker process runs outside Next. A module it loads must not import next/navigation or next/link (they need a
 * request) or a component. This test follows the imports from worker.ts through `@/` and relative paths and reports
 * the first offender with the chain that reaches it. `import type` lines are skipped: they are erased.
 */
const ROOT = process.cwd();
const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\s)[^"'`;]*?from\s+["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const FORBIDDEN = /^next\/(?:navigation|link)$/;

function specifiers(source: string): string[] {
  return [...source.matchAll(IMPORT)].map((match) => match[1] ?? match[2] ?? match[3]);
}

function resolveFile(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? path.join(ROOT, "src", specifier.slice(2))
    : specifier.startsWith(".")
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (!base) return null;
  const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, path.join(base, "index.ts"), path.join(base, "index.tsx")];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null;
}

/** A specifier of our own code: one this test must be able to follow. */
function isLocal(specifier: string): boolean {
  return specifier.startsWith("@/") || specifier.startsWith(".");
}

/**
 * Problems in everything reachable from `entry`, each with the chain of files that leads to it. A local import that
 * does not resolve is a problem too (the walk would silently stop there), except the generated Prisma client.
 */
function workerProblems(entry: string): string[] {
  const seen = new Set<string>();
  const queue: Array<{ file: string; trail: string[] }> = [{ file: path.join(ROOT, entry), trail: [entry] }];
  const problems: string[] = [];
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { file, trail } = next;
    if (seen.has(file)) continue;
    seen.add(file);
    const name = path.relative(ROOT, file);
    if (file.endsWith(".tsx")) problems.push(`${name} is a component (${trail.join(" > ")})`);
    for (const specifier of specifiers(readFileSync(file, "utf8"))) {
      if (FORBIDDEN.test(specifier)) problems.push(`${name} imports ${specifier} (${trail.join(" > ")})`);
      const target = resolveFile(file, specifier);
      if (!target && isLocal(specifier) && !specifier.startsWith("@/generated/")) {
        problems.push(`${name} imports ${specifier}, which this test cannot resolve (${trail.join(" > ")})`);
      }
      if (target) queue.push({ file: target, trail: [...trail, path.relative(ROOT, target)] });
    }
  }
  return problems;
}

describe("what the worker process loads", () => {
  it("reads import, export-from, side-effect and dynamic imports, and skips import type", () => {
    const source = [
      'import { a } from "@/a";',
      'import type { B } from "@/b";',
      'export { c } from "./c";',
      'import "server-only";',
      'const { d } = await import("@/d");',
    ].join("\n");
    expect(specifiers(source)).toEqual(["@/a", "./c", "server-only", "@/d"]);
  });

  it("finds a known offender: the auth feature's server.ts reaches next/navigation", () => {
    expect(workerProblems("src/features/auth/server.ts").join("\n")).toMatch(/page-guard\.ts imports next\/navigation/);
  });

  it("reports a local import it cannot resolve, but not the generated Prisma client", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "worker-imports-"));
    try {
      const entry = path.join(dir, "entry.ts");
      writeFileSync(entry, ['import { a } from "@/does/not-exist";', 'import { b } from "./missing";', 'import { c } from "@/generated/prisma";'].join("\n"));
      const problems = workerProblems(path.relative(ROOT, entry));
      expect(problems).toHaveLength(2);
      expect(problems.join("\n")).toMatch(/imports @\/does\/not-exist, which this test cannot resolve/);
      expect(problems.join("\n")).toMatch(/imports \.\/missing, which this test cannot resolve/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("loads nothing that needs a request, and no component", () => {
    expect(workerProblems("worker.ts")).toEqual([]);
  });

  it("starts from small public modules: worker.ts imports no feature's server.ts", () => {
    const imports = specifiers(readFileSync(path.join(ROOT, "worker.ts"), "utf8")).filter((specifier) => specifier.startsWith("@/features/"));
    expect(imports.length).toBeGreaterThan(0);
    for (const specifier of imports) expect(specifier, specifier).toMatch(/^@\/features\/[a-z-]+\/(?:worker|env)$/);
  });
});
