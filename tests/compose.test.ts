import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const compose = readFileSync("docker-compose.yml", "utf8");

/** The `- "host:container"` lines of every `ports:` list. */
function publishedPorts(text: string): string[] {
  const ports: string[] = [];
  let inPorts = false;
  for (const line of text.split("\n")) {
    if (/^\s*ports:\s*$/.test(line)) inPorts = true;
    else if (inPorts && /^\s*-\s/.test(line)) ports.push(line.trim());
    else inPorts = false;
  }
  return ports;
}

describe("docker-compose.yml", () => {
  it("publishes every port on BIND_ADDRESS, which is 127.0.0.1 unless the operator says otherwise", () => {
    const ports = publishedPorts(compose);
    expect(ports).toHaveLength(5);
    for (const port of ports) expect(port, port).toMatch(/^- "\$\{BIND_ADDRESS:-127\.0\.0\.1\}:\$\{[A-Z_]+:-\d+\}:\d+"$/);
  });

  it("does not stop every compose command when a variable is unset: the app checks them at boot", () => {
    expect(compose).toContain("BETTER_AUTH_SECRET: ${BETTER_AUTH_SECRET:-}");
    expect(compose).toContain("AI_PROVIDER: ${AI_PROVIDER:-}");
    // No required-variable syntax anywhere in the file, comments included.
    expect(compose).not.toContain(":?");
  });
});
