import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "site.name": { th: "ศูนย์ช่วยเหลือ U-FAQ", en: "U-FAQ Help Center" },
  "site.tagline": { th: "ค้นหาคู่มือและคำถามที่พบบ่อย", en: "Search guides and frequently asked questions" },
  "lang.th": { th: "ไทย", en: "ไทย" },
  "lang.en": { th: "English", en: "English" },
  "email.test.subject": { th: "อีเมลทดสอบจาก {siteName}", en: "Test email from {siteName}" },
  "email.test.body": {
    th: "ถ้าคุณได้รับอีเมลฉบับนี้ แสดงว่าระบบส่งอีเมลของ {siteName} ทำงานถูกต้อง",
    en: "If you received this message, outgoing email from {siteName} is working.",
  },
};
