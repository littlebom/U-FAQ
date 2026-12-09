import { describe, expect, it } from "vitest";
import { readAuthEnv } from "./auth-env";

const TENANT = "0a1b2c3d-4e5f-6789-abcd-ef0123456789";
const base = { BETTER_AUTH_SECRET: "x".repeat(32), APP_URL: "http://localhost:3000" };

describe("readAuthEnv", () => {
  it("reads the secret and URL, with Microsoft off when no ENTRA_* is set", () => {
    expect(readAuthEnv(base)).toEqual({
      secret: "x".repeat(32),
      appUrl: "http://localhost:3000",
      entra: null,
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
    });
  });

  it("treats empty ENTRA_* values as unset", () => {
    expect(readAuthEnv({ ...base, ENTRA_TENANT_ID: "", ENTRA_CLIENT_ID: "", ENTRA_CLIENT_SECRET: "" }).entra).toBeNull();
  });

  it("turns Microsoft on when all three ENTRA_* values are set", () => {
    const env = { ...base, ENTRA_TENANT_ID: TENANT, ENTRA_CLIENT_ID: "client", ENTRA_CLIENT_SECRET: "secret" };
    expect(readAuthEnv(env).entra).toEqual({ tenantId: TENANT, clientId: "client", clientSecret: "secret" });
  });

  it("refuses a partial ENTRA_* set", () => {
    expect(() => readAuthEnv({ ...base, ENTRA_TENANT_ID: TENANT })).toThrow(/ENTRA_.*together/);
  });

  it("refuses a secret shorter than 32 characters and names every problem", () => {
    expect(() => readAuthEnv({ BETTER_AUTH_SECRET: "short", APP_URL: "nope" })).toThrow(/BETTER_AUTH_SECRET.*APP_URL/);
  });

  it("accepts a tenant GUID", () => {
    expect(readAuthEnv({ ...base, ENTRA_TENANT_ID: TENANT.toUpperCase(), ENTRA_CLIENT_ID: "c", ENTRA_CLIENT_SECRET: "s" }).entra?.tenantId).toBe(
      TENANT.toUpperCase(),
    );
  });

  it("refuses a multi-tenant value such as common", () => {
    for (const tenant of ["common", "organizations", "Consumers"]) {
      expect(() => readAuthEnv({ ...base, ENTRA_TENANT_ID: tenant, ENTRA_CLIENT_ID: "c", ENTRA_CLIENT_SECRET: "s" })).toThrow(
        /ENTRA_TENANT_ID.*multi-tenant/,
      );
    }
  });

  it("refuses a tenant that is not a GUID", () => {
    expect(() => readAuthEnv({ ...base, ENTRA_TENANT_ID: "chula.ac.th", ENTRA_CLIENT_ID: "c", ENTRA_CLIENT_SECRET: "s" })).toThrow(
      /ENTRA_TENANT_ID must be a tenant GUID/,
    );
  });

  describe("client IP for rate limits", () => {
    it("reads one header and no proxy list by default, also when both are empty", () => {
      expect(readAuthEnv(base).ipAddress).toEqual({ ipAddressHeaders: ["x-forwarded-for"] });
      expect(readAuthEnv({ ...base, CLIENT_IP_HEADER: " ", TRUSTED_PROXIES: "" }).ipAddress).toEqual({ ipAddressHeaders: ["x-forwarded-for"] });
    });

    it("uses CLIENT_IP_HEADER as the only header, lower-cased", () => {
      expect(readAuthEnv({ ...base, CLIENT_IP_HEADER: "X-Real-IP" }).ipAddress).toEqual({ ipAddressHeaders: ["x-real-ip"] });
    });

    it("refuses a CLIENT_IP_HEADER that is not one header name", () => {
      for (const header of ["x-real-ip, x-forwarded-for", "x real ip", "x-real-ip:"]) {
        expect(() => readAuthEnv({ ...base, CLIENT_IP_HEADER: header })).toThrow(/CLIENT_IP_HEADER must be one header name/);
      }
    });

    it("reads TRUSTED_PROXIES as IPs and CIDR ranges", () => {
      expect(readAuthEnv({ ...base, TRUSTED_PROXIES: "10.0.0.5, 172.18.0.0/16,fd00::/8, ::1" }).ipAddress).toEqual({
        ipAddressHeaders: ["x-forwarded-for"],
        trustedProxies: ["10.0.0.5", "172.18.0.0/16", "fd00::/8", "::1"],
      });
    });

    it("refuses a TRUSTED_PROXIES entry that is not an IP or CIDR range, naming it", () => {
      for (const value of ["proxy.local", "10.0.0.0/33", "fd00::/129", "10.0.0.1,,10.0.0.2", "10.0.0.0/"]) {
        expect(() => readAuthEnv({ ...base, TRUSTED_PROXIES: value })).toThrow(/TRUSTED_PROXIES must be a comma-separated list/);
      }
      expect(() => readAuthEnv({ ...base, TRUSTED_PROXIES: "10.0.0.1, nginx" })).toThrow(/"nginx"/);
    });
  });
});
