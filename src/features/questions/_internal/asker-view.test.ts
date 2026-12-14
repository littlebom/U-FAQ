import { describe, expect, it } from "vitest";
import { askerStatus } from "./asker-view";

describe("askerStatus (spec 2 §6)", () => {
  it("shows the asker four statuses and hides how the desk works", () => {
    expect(askerStatus("PENDING_VERIFY")).toBe("PENDING_VERIFY");
    for (const status of ["OPEN", "ASSIGNED", "IN_REVIEW"] as const) expect(askerStatus(status), status).toBe("RECEIVED");
    expect(askerStatus("ANSWERED")).toBe("ANSWERED");
    expect(askerStatus("CLOSED")).toBe("CLOSED");
  });
});
