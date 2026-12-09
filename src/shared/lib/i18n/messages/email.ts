import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "email.test.subject": { th: "อีเมลทดสอบจาก {siteName}", en: "Test email from {siteName}" },
  "email.test.body": {
    th: "ถ้าคุณได้รับอีเมลฉบับนี้ แสดงว่าระบบส่งอีเมลของ {siteName} ทำงานถูกต้อง",
    en: "If you received this message, outgoing email from {siteName} is working.",
  },
  "email.magicLink.subject": { th: "ลิงก์เข้าสู่ระบบ {siteName}", en: "Your sign-in link for {siteName}" },
  "email.magicLink.intro": {
    th: "กดปุ่มด้านล่างเพื่อเข้าสู่ระบบ {siteName}",
    en: "Use the button below to sign in to {siteName}.",
  },
  "email.magicLink.action": { th: "เข้าสู่ระบบ", en: "Sign in" },
  "email.magicLink.expiry": {
    th: "ลิงก์นี้ใช้ได้ครั้งเดียวและหมดอายุใน {minutes} นาที",
    en: "This link works once and expires in {minutes} minutes.",
  },
  "email.magicLink.ignore": {
    th: "ถ้าคุณไม่ได้ขอลิงก์นี้ ไม่ต้องทำอะไร บัญชีของคุณยังปลอดภัย",
    en: "If you did not ask for this link, you can ignore this email. Your account is safe.",
  },
};
