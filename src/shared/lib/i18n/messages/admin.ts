import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "admin.title": { th: "หลังบ้าน", en: "Admin" },
  "admin.welcome": { th: "สวัสดี {name}", en: "Hello, {name}" },
  "admin.welcomeSub": {
    th: "จากที่นี่ เจ้าหน้าที่จะจัดการหมวดหมู่ บทความ และผู้ใช้",
    en: "From here, staff manage categories, articles and users.",
  },
  "admin.account": { th: "บัญชีของฉัน", en: "My account" },
  "admin.portal": { th: "ไปหน้า Portal", en: "Open the Portal" },
  "admin.nav.label": { th: "เมนูหลังบ้าน", en: "Admin sections" },
  "admin.nav.home": { th: "หน้าแรก", en: "Home" },
  "admin.nav.categories": { th: "หมวดหมู่", en: "Categories" },
  "admin.nav.articles": { th: "บทความ", en: "Articles" },
  "admin.tools.label": { th: "บัญชีและภาษา", en: "Account and language" },
  "admin.forbidden.title": { th: "ไม่มีสิทธิ์เข้าหน้านี้", en: "You cannot open this page" },
  "admin.forbidden.body": {
    th: "หน้าหลังบ้านสำหรับเจ้าหน้าที่เท่านั้น ถ้าคุณเป็นเจ้าหน้าที่ กรุณาขอให้ผู้ดูแลระบบเพิ่มอีเมลของคุณ",
    en: "The admin area is for staff only. If you are staff, ask an administrator to add your email.",
  },
};
