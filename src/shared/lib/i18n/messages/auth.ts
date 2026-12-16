import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "auth.login.title": { th: "เข้าสู่ระบบ", en: "Sign in" },
  "auth.login.sub": {
    th: "เข้าสู่ระบบเพื่อจัดการบัญชีและติดตามคำถามของคุณ",
    en: "Sign in to manage your account and follow your questions.",
  },
  "auth.microsoft": { th: "เข้าสู่ระบบด้วย Microsoft 365", en: "Sign in with Microsoft 365" },
  "auth.or": { th: "หรือ", en: "or" },
  "auth.email.label": { th: "อีเมล", en: "Email" },
  "auth.email.placeholder": { th: "name@example.com", en: "name@example.com" },
  "auth.email.submit": { th: "ส่งลิงก์เข้าสู่ระบบ", en: "Email me a sign-in link" },
  "auth.email.sending": { th: "กำลังส่ง…", en: "Sending…" },
  "auth.email.hint": {
    th: "เราจะส่งลิงก์ที่ใช้ได้ครั้งเดียวไปที่อีเมลนี้ ไม่ต้องใช้รหัสผ่าน",
    en: "We will email you a one-time link. No password needed.",
  },
  "auth.email.sentTitle": { th: "ตรวจกล่องอีเมลของคุณ", en: "Check your email" },
  "auth.email.sentBody": {
    th: "ถ้าอีเมล {email} ใช้ลิงก์เข้าสู่ระบบได้ คุณจะได้รับลิงก์ภายในไม่กี่นาที ลิงก์หมดอายุใน 15 นาที",
    en: "If {email} can sign in with a link, it will arrive within a few minutes. The link expires in 15 minutes.",
  },
  "auth.email.sentRetry": {
    th: "ไม่ได้รับอีเมล? ตรวจในโฟลเดอร์สแปม หรือขอลิงก์ใหม่",
    en: "Nothing arrived? Check your spam folder, or ask for a new link.",
  },
  "auth.email.again": { th: "ใช้อีเมลอื่นหรือขอลิงก์ใหม่", en: "Use another email or ask again" },
  "auth.staffNote": {
    th: "เจ้าหน้าที่ของจุฬาฯ กรุณาเข้าสู่ระบบด้วย Microsoft 365",
    en: "Chula staff: please sign in with Microsoft 365.",
  },
  "auth.tabs.label": { th: "วิธีเข้าสู่ระบบ", en: "Sign-in method" },
  "auth.tab.password": { th: "รหัสผ่าน", en: "Password" },
  "auth.tab.emailLink": { th: "ลิงก์ทางอีเมล", en: "Email link" },
  "auth.password.note": {
    th: "รหัสผ่านมีเฉพาะบัญชีเจ้าหน้าที่ที่ผู้ดูแลระบบสร้างให้ ผู้ใช้อื่นเข้าสู่ระบบด้วยลิงก์ทางอีเมล",
    en: "Passwords exist only for staff accounts that an administrator created. Everyone else signs in with an email link.",
  },
  "auth.password.label": { th: "รหัสผ่าน", en: "Password" },
  "auth.password.submit": { th: "เข้าสู่ระบบ", en: "Sign in" },
  "auth.password.invalid": { th: "อีเมลหรือรหัสผ่านไม่ถูกต้อง", en: "Wrong email or password." },
  "auth.backHome": { th: "กลับหน้าแรก", en: "Back to the home page" },
  "auth.error.linkInvalid": {
    th: "ลิงก์นี้ใช้ไปแล้วหรือหมดอายุ กรุณาขอลิงก์ใหม่",
    en: "This link was already used or has expired. Please ask for a new one.",
  },
  "auth.error.disabled": {
    th: "บัญชีนี้ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแลระบบ",
    en: "This account is disabled. Please contact an administrator.",
  },
  "auth.error.notLinked": {
    th: "ไม่สามารถเชื่อมบัญชี Microsoft นี้กับบัญชีในระบบได้ กรุณาติดต่อผู้ดูแลระบบ",
    en: "This Microsoft account could not be linked to your account. Please contact an administrator.",
  },
  "auth.error.noEmail": {
    th: "บัญชี Microsoft นี้ไม่มีอีเมล กรุณาติดต่อผู้ดูแลระบบ",
    en: "This Microsoft account has no email address. Please contact an administrator.",
  },
  "auth.error.unavailable": {
    th: "ระบบส่งอีเมลขัดข้องชั่วคราว กรุณาลองใหม่ในอีกสักครู่",
    en: "Email is temporarily unavailable. Please try again in a moment.",
  },
  "auth.error.tooMany": {
    th: "ขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่",
    en: "Too many attempts. Please wait a moment and try again.",
  },
  "auth.error.generic": { th: "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่", en: "Sign-in failed. Please try again." },
  "brand.wordmark": { th: "U-FAQ", en: "U-FAQ" },
};
