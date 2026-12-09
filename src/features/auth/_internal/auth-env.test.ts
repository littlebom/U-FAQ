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
