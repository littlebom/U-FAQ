import { describe, expect, it } from "vitest";
import { clientIpOf } from "./client-ip";

const headers = (values: Record<string, string>) => new Headers(values);
const DEFAULT = { ipAddressHeaders: ["x-forwarded-for"] as [string] };

describe("clientIpOf (the address better-auth's limiter uses)", () => {
  it("reads a single address from x-forwarded-for", () => {
    expect(clientIpOf(headers({ "x-forwarded-for": "203.0.113.7" }), DEFAULT, true)).toBe("203.0.113.7");
  });

  it("does not trust a chain without TRUSTED_PROXIES, and walks it from the right with them", () => {
    const chain = headers({ "x-forwarded-for": "198.51.100.9, 10.0.0.2" });
    expect(clientIpOf(chain, DEFAULT, true)).toBeNull();
    expect(clientIpOf(chain, { ...DEFAULT, trustedProxies: ["10.0.0.0/8"] }, true)).toBe("198.51.100.9");
  });

  it("reads the one header named by CLIENT_IP_HEADER", () => {
    expect(clientIpOf(headers({ "x-real-ip": "203.0.113.8", "x-forwarded-for": "1.1.1.1" }), { ipAddressHeaders: ["x-real-ip"] }, true)).toBe("203.0.113.8");
  });

  it("collapses IPv6 to its /64", () => {
    expect(clientIpOf(headers({ "x-forwarded-for": "2001:db8::1" }), DEFAULT, true)).toBe("2001:0db8:0000:0000:0000:0000:0000:0000");
  });

  it("without an address: 127.0.0.1 outside production, null in production", () => {
    expect(clientIpOf(headers({}), DEFAULT, false)).toBe("127.0.0.1");
    expect(clientIpOf(headers({}), DEFAULT, true)).toBeNull();
  });
});
