import type { Message } from "../messages";

/** The Portal search box and the search page. */
export const MESSAGES: Record<string, Message> = {
  "search.label": { th: "ค้นหาบทความ", en: "Search articles" },
  "search.placeholder": { th: "พิมพ์คำถามหรือคำค้น", en: "Type a question or keywords" },
  "search.submit": { th: "ค้นหา", en: "Search" },
  "search.title": { th: "ค้นหา", en: "Search" },
  "search.resultsFor": { th: "ผลการค้นหา “{query}”", en: "Results for “{query}”" },
  "search.count": { th: "พบ {count} บทความ", en: "{count} articles found" },
  "search.countOne": { th: "พบ {count} บทความ", en: "{count} article found" },
  "search.empty": { th: "พิมพ์สิ่งที่ต้องการค้นหาในช่องด้านบน", en: "Type what you are looking for above." },
  "search.tooShort": { th: "พิมพ์อย่างน้อย 2 ตัวอักษร", en: "Type at least 2 characters." },
  "search.tooLong": { th: "คำค้นยาวเกิน 200 ตัวอักษร", en: "Use at most 200 characters." },
  "search.none": {
    th: "ไม่พบบทความที่ตรงกับ “{query}” ลองใช้คำอื่น หรือดูตามหมวดหมู่",
    en: "No articles match “{query}”. Try other words, or browse the categories.",
  },
  "search.browse": { th: "ดูหมวดหมู่ทั้งหมด", en: "Browse all categories" },
  "search.limited": { th: "ค้นหาบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่", en: "Too many searches. Wait a moment and try again." },
};
