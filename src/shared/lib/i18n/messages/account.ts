import type { Message } from "../messages";

export const MESSAGES: Record<string, Message> = {
  "account.title": { th: "บัญชีของฉัน", en: "My account" },
  "account.sub": { th: "ชื่อ ภาษา และการออกจากระบบ", en: "Your name, language and sign-out" },
  "account.email": { th: "อีเมล", en: "Email" },
  "account.role": { th: "บทบาท", en: "Role" },
  "account.role.USER": { th: "ผู้ใช้ทั่วไป", en: "User" },
  "account.role.STAFF": { th: "เจ้าหน้าที่", en: "Staff" },
  "account.role.SUPERVISOR": { th: "หัวหน้างาน", en: "Supervisor" },
  "account.role.ADMIN": { th: "ผู้ดูแลระบบ", en: "Administrator" },
  "account.name": { th: "ชื่อที่แสดง", en: "Display name" },
  "account.save": { th: "บันทึก", en: "Save" },
  "account.saved": { th: "บันทึกแล้ว", en: "Saved" },
  "account.saveFailed": { th: "บันทึกไม่สำเร็จ กรุณาลองใหม่", en: "Could not save. Please try again." },
  "account.language": { th: "ภาษา", en: "Language" },
  "account.languageFailed": { th: "เปลี่ยนภาษาไม่สำเร็จ กรุณาลองใหม่", en: "Could not change the language. Please try again." },
  "account.admin": { th: "ไปหน้าหลังบ้าน", en: "Go to the admin area" },
  "account.signOut": { th: "ออกจากระบบ", en: "Sign out" },
  "account.questions.title": { th: "คำถามของฉัน", en: "My questions" },
  "account.questions.body": { th: "ดูคำถามที่คุณส่งถึงเจ้าหน้าที่และคำตอบ", en: "See the questions you sent to our staff, and the answers." },
  "account.questions.open": { th: "เปิดคำถามของฉัน", en: "Open my questions" },
  "account.delete": { th: "ลบบัญชี", en: "Delete account" },
  "account.delete.warning": {
    th: "การลบบัญชีจะลบข้อมูลบัญชี การเข้าสู่ระบบทั้งหมด และคำถามที่ส่งด้วยบัญชีนี้หรือด้วยอีเมลของบัญชีนี้ทันที",
    en: "Deleting your account removes your account, every sign-in, and the questions sent with this account or its email address right away.",
  },
  "account.delete.understand": {
    th: "ฉันเข้าใจว่าการลบบัญชีย้อนกลับไม่ได้",
    en: "I understand that deleting my account cannot be undone",
  },
  "account.delete.confirm": { th: "ยืนยันการลบบัญชี", en: "Delete my account" },
  "account.delete.cancel": { th: "ยกเลิก", en: "Cancel" },
  "account.delete.reauth": {
    th: "เพื่อความปลอดภัย กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่ก่อนลบบัญชี",
    en: "For your security, sign out and sign in again before deleting your account.",
  },
  "account.delete.lastAdmin": {
    th: "คุณเป็นผู้ดูแลระบบคนสุดท้าย จึงลบบัญชีไม่ได้ กรุณาเพิ่มผู้ดูแลระบบคนอื่นก่อน",
    en: "You are the last administrator, so you cannot delete your account. Add another administrator first.",
  },
  "account.delete.failed": { th: "ลบบัญชีไม่สำเร็จ กรุณาลองใหม่", en: "Could not delete the account. Please try again." },
};
