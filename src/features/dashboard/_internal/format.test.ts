import { describe, expect, it } from "vitest";
import { averagePerCategory, compactNumber, dayRange, longDate, relativeTime, shortDay, wholeNumber } from "./format";

const now = new Date("2026-12-10T03:00:00.000Z"); // 10:00 on Thursday 10 December 2026 in Bangkok

describe("dates", () => {
  it("writes the Thai date with the Buddhist year and the English date with the Gregorian year", () => {
    expect(longDate("th", now)).toBe("วันพฤหัสบดีที่ 10 ธันวาคม 2569");
    expect(longDate("en", now)).toBe("Thursday, 10 December 2026");
  });

  it("reads the day in Bangkok, not in UTC", () => {
    expect(longDate("th", new Date("2026-12-10T17:30:00.000Z"))).toBe("วันศุกร์ที่ 11 ธันวาคม 2569");
  });

  it("writes a short day and a range of days", () => {
    expect(shortDay("th", "2026-11-11")).toBe("11 พ.ย.");
    expect(shortDay("en", "2026-11-11")).toBe("11 Nov");
    expect(dayRange("th", "2026-11-11", "2026-12-10")).toBe("11 พ.ย. – 10 ธ.ค. 2569");
    expect(dayRange("en", "2026-11-11", "2026-12-10")).toBe("11 Nov – 10 Dec 2026");
  });
});

describe("numbers", () => {
  it("groups thousands and shortens millions", () => {
    expect(wholeNumber("th", 12486)).toBe("12,486");
    expect(compactNumber("th", 999_999)).toBe("999,999");
    expect(compactNumber("th", 2_360_000)).toBe("2.36 ล้าน");
    expect(compactNumber("en", 2_360_000)).toBe("2.36M");
  });

  it("averages articles per category with at most one decimal, and has no answer without a category", () => {
    expect(averagePerCategory("th", 48, 6)).toBe("8");
    expect(averagePerCategory("th", 22, 3)).toBe("7.3");
    expect(averagePerCategory("th", 5, 0)).toBeNull();
  });
});

describe("relativeTime", () => {
  const at = (iso: string) => relativeTime("th", iso, now);

  it("counts minutes within the hour and hours within the same Bangkok day", () => {
    expect(at("2026-12-10T02:59:30.000Z")).toBe("เมื่อสักครู่");
    expect(at("2026-12-10T02:48:00.000Z")).toBe("เมื่อ 12 นาทีที่แล้ว");
    expect(at("2026-12-09T22:00:00.000Z")).toBe("เมื่อ 5 ชั่วโมงที่แล้ว");
  });

  it("names yesterday with its time in Bangkok, also when fewer than 24 hours passed", () => {
    expect(at("2026-12-09T09:42:00.000Z")).toBe("เมื่อวานนี้ 16:42");
    expect(at("2026-12-09T16:50:00.000Z")).toBe("เมื่อวานนี้ 23:50");
  });

  it("counts days up to six, then writes the date", () => {
    expect(at("2026-12-07T09:42:00.000Z")).toBe("เมื่อ 3 วันที่แล้ว");
    expect(at("2026-12-03T18:00:00.000Z")).toBe("เมื่อ 6 วันที่แล้ว");
    expect(at("2026-12-03T10:00:00.000Z")).toBe("3 ธ.ค. 2569");
  });

  it("treats a time in the future as now, and speaks English", () => {
    expect(at("2026-12-10T05:00:00.000Z")).toBe("เมื่อสักครู่");
    expect(relativeTime("en", "2026-12-09T22:00:00.000Z", now)).toBe("5 hr ago");
    expect(relativeTime("en", "2026-12-09T09:42:00.000Z", now)).toBe("yesterday 16:42");
  });
});
