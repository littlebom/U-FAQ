import type { Message } from "../messages";

/** /admin/settings: site name, contact email and privacy policy (ADMIN only). */
export const MESSAGES: Record<string, Message> = {
  "settings.title": { th: "ตั้งค่า", en: "Settings" },
  "settings.sub": {
    th: "ชื่อเว็บไซต์ อีเมลติดต่อ และนโยบายความเป็นส่วนตัว",
    en: "Site name, contact email and privacy policy.",
  },
  "settings.site.title": { th: "เว็บไซต์", en: "Website" },
  "settings.field.siteTh": { th: "ชื่อเว็บไซต์ (ไทย)", en: "Site name (Thai)" },
  "settings.field.siteEn": { th: "ชื่อเว็บไซต์ (อังกฤษ)", en: "Site name (English)" },
  "settings.field.siteHint": { th: "เว้นว่างเพื่อใช้ชื่อตั้งต้นของระบบ", en: "Leave empty to use the built-in name." },
  "settings.field.contactEmail": { th: "อีเมลติดต่อ", en: "Contact email" },
  "settings.field.contactHint": {
    th: "แสดงที่ท้ายหน้า Portal และในหน้านโยบาย เว้นว่างได้",
    en: "Shown at the end of Portal pages and on the policy page. May be empty.",
  },
  "settings.policy.title": { th: "นโยบายความเป็นส่วนตัว", en: "Privacy policy" },
  "settings.policy.hint": {
    th: "แสดงที่หน้านโยบายของ Portal ฉบับภาษาอังกฤษเว้นว่างได้ ระบบจะแสดงฉบับภาษาไทยแทน",
    en: "Shown on the Portal's policy page. English may be empty: the Thai text is shown instead.",
  },
  "settings.policy.th": { th: "นโยบาย (ภาษาไทย)", en: "Policy (Thai)" },
  "settings.policy.en": { th: "นโยบาย (ภาษาอังกฤษ)", en: "Policy (English)" },
  "settings.policy.placeholder": { th: "พิมพ์นโยบายที่นี่", en: "Write the policy here" },
  "settings.policy.view": { th: "เปิดหน้านโยบาย", en: "Open the policy page" },
  "settings.save": { th: "บันทึก", en: "Save" },
  "settings.saving": { th: "กำลังบันทึก…", en: "Saving…" },
  "settings.saved": { th: "บันทึกแล้ว", en: "Saved" },
  "settings.error.validation": {
    th: "ข้อมูลไม่ถูกต้อง กรุณาตรวจอีเมลติดต่อ และชื่อเว็บไซต์ต้องไม่เกิน 100 ตัวอักษร",
    en: "Please check the contact email; a site name may have at most 100 characters.",
  },
  "settings.error.policyThRequired": {
    th: "ต้องมีนโยบายฉบับภาษาไทยก่อนจึงบันทึกฉบับภาษาอังกฤษได้",
    en: "The policy needs a Thai text before an English one can be saved.",
  },
  "settings.error.forbidden": {
    th: "คุณไม่มีสิทธิ์บันทึกค่าตั้ง กรุณาเข้าสู่ระบบใหม่",
    en: "You are not allowed to save settings. Please sign in again.",
  },
  "settings.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "Could not connect. Please try again." },
  "settings.error.generic": { th: "บันทึกไม่สำเร็จ กรุณาลองใหม่", en: "Could not save. Please try again." },
};
