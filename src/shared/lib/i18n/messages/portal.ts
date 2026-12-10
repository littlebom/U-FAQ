import type { Message } from "../messages";

/** The public Portal: home, category and article pages. */
export const MESSAGES: Record<string, Message> = {
  "portal.account": { th: "บัญชีของฉัน", en: "My account" },
  "portal.categories": { th: "หมวดหมู่", en: "Categories" },
  "portal.noCategories": { th: "ยังไม่มีหมวดหมู่", en: "No categories yet" },
  "portal.popular": { th: "บทความที่มีผู้อ่านมาก", en: "Most read" },
  "portal.count": { th: "{count} บทความ", en: "{count} articles" },
  "portal.countOne": { th: "{count} บทความ", en: "{count} article" },
  "portal.empty": { th: "ยังไม่มีบทความในหมวดนี้", en: "No articles in this category yet" },
  "portal.type.FAQ": { th: "คำถามที่พบบ่อย", en: "Frequently asked questions" },
  "portal.type.GUIDE": { th: "คู่มือ", en: "Guides" },
  "portal.back.home": { th: "กลับหน้าแรก", en: "Back to the home page" },
  "portal.back.category": { th: "กลับไปหมวด {name}", en: "Back to {name}" },
  "portal.toc": { th: "ในหน้านี้", en: "On this page" },
  "portal.thaiOnly": {
    th: "บทความนี้ยังไม่มีฉบับภาษาอังกฤษ จึงแสดงฉบับภาษาไทย",
    en: "This article is not available in English yet. The Thai version is shown.",
  },
  "portal.thaiBadge": { th: "ภาษาไทย", en: "In Thai" },
  "portal.updated": { th: "ปรับปรุงล่าสุด {date}", en: "Last updated {date}" },
  "portal.related": { th: "บทความอื่นในหมวดนี้", en: "More in this category" },
  "portal.notFound.title": { th: "ไม่พบหน้านี้", en: "Page not found" },
  "portal.notFound.body": {
    th: "หน้านี้อาจถูกย้าย ถูกลบ หรือยังไม่เผยแพร่",
    en: "It may have been moved, removed, or not published yet.",
  },
  "portal.privacy.title": { th: "นโยบายความเป็นส่วนตัว", en: "Privacy policy" },
  "portal.privacy.empty": { th: "ยังไม่มีนโยบายความเป็นส่วนตัวที่เผยแพร่", en: "No privacy policy has been published yet." },
  "portal.privacy.thaiOnly": {
    th: "นโยบายนี้ยังไม่มีฉบับภาษาอังกฤษ จึงแสดงฉบับภาษาไทย",
    en: "This policy is not available in English yet. The Thai version is shown.",
  },
  "portal.privacy.contact": { th: "มีคำถามเกี่ยวกับนโยบายนี้ ติดต่อ", en: "Questions about this policy? Contact" },
  "portal.footer.label": { th: "ข้อมูลท้ายหน้า", en: "Page information" },
  "portal.contact": { th: "ติดต่อ", en: "Contact" },
  "portal.home.title": { th: "มีอะไรให้เราช่วยไหม?", en: "How can we help?" },
  "portal.home.summary": { th: "{categories} หมวดหมู่ · {articles} บทความ", en: "{categories} categories · {articles} articles" },
  "portal.recent": { th: "อัปเดตล่าสุด", en: "Recently updated" },
  "portal.help.title": { th: "ไม่พบคำตอบที่ต้องการ?", en: "Can't find what you need?" },
  "portal.help.body": { th: "ส่งอีเมลถึงเจ้าหน้าที่ได้ที่ {email}", en: "Email our staff at {email}" },
  "portal.help.action": { th: "ติดต่อเจ้าหน้าที่", en: "Contact staff" },
};
