import { describe, expect, it } from "vitest";
import { validateEnv } from "./env";

const good = {
  DATABASE_URL: "postgresql://u:p@localhost:5433/ufaq",
  REDIS_URL: "redis://localhost:6380",
  APP_URL: "http://localhost:3000",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1026",
  MAIL_FROM: "U-FAQ <no-reply@localhost>",
} as unknown as NodeJS.ProcessEnv;

describe("validateEnv", () => {
  it("returns the parsed values when everything is set", () => {
    expect(validateEnv(good).SMTP_PORT).toBe(1026);
  });

  it("names every missing variable in one error", () => {
    const partial: Record<string, string | undefined> = { ...good };
    delete partial.REDIS_URL;
    delete partial.MAIL_FROM;
    expect(() => validateEnv(partial as unknown as NodeJS.ProcessEnv)).toThrow(/REDIS_URL.*MAIL_FROM/);
  });

  it("rejects a port that is not a number", () => {
    expect(() => validateEnv({ ...good, SMTP_PORT: "abc" } as unknown as NodeJS.ProcessEnv)).toThrow(/SMTP_PORT/);
  });

  it("rejects an APP_URL that is not a URL", () => {
    expect(() => validateEnv({ ...good, APP_URL: "localhost" } as unknown as NodeJS.ProcessEnv)).toThrow(/APP_URL/);
  });

  it("checks the AI settings too", () => {
    expect(() => validateEnv({ ...good, AI_PROVIDER: "openai" } as unknown as NodeJS.ProcessEnv)).toThrow(/AI_PROVIDER/);
    expect(() => validateEnv({ ...good, AI_PROVIDER: "gemini" } as unknown as NodeJS.ProcessEnv)).toThrow(/GEMINI_API_KEY/);
  });

  it("accepts UPLOAD_DIR and its absence, and rejects an empty one", () => {
    expect(() => validateEnv({ ...good, UPLOAD_DIR: "/var/lib/ufaq/uploads" } as unknown as NodeJS.ProcessEnv)).not.toThrow();
    expect(() => validateEnv(good)).not.toThrow();
    expect(() => validateEnv({ ...good, UPLOAD_DIR: "" } as unknown as NodeJS.ProcessEnv)).toThrow(/UPLOAD_DIR/);
  });

  it("requires UPLOAD_DIR in production", () => {
    // AI_PROVIDER=fake is refused in production (ai/env.ts): Gemini with a key, so that UPLOAD_DIR is the only thing missing.
    const production = { ...good, NODE_ENV: "production", AI_PROVIDER: "gemini", GEMINI_API_KEY: "k" } as unknown as NodeJS.ProcessEnv;
    expect(() => validateEnv(production)).toThrow(/UPLOAD_DIR/);
    expect(() => validateEnv({ ...production, UPLOAD_DIR: "/data/uploads" } as unknown as NodeJS.ProcessEnv)).not.toThrow();
  });
});
