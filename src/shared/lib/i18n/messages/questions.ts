import type { Message } from "../messages";

/** The question system (spec 2). This slice starts with the card in /admin/settings; plans 2B to 2D add to it. */
export const MESSAGES: Record<string, Message> = {
  "qset.title": { th: "ระบบคำถาม", en: "Questions" },
  "qset.hint": {
    th: "มีผลกับคำถามใหม่เท่านั้น คำถามที่อยู่ในระบบแล้วเดินต่อตามปกติ",
    en: "Applies to new questions only. Questions already in the system keep moving.",
  },
  "qset.mode.legend": { th: "การรับคำถาม", en: "Who may ask" },
  "qset.mode.OPEN": { th: "เปิดรับทั่วไป", en: "Open to everyone" },
  "qset.mode.OPEN.hint": {
    th: "ใครก็ถามได้ ผู้ที่ไม่ได้เข้าสู่ระบบต้องยืนยันอีเมลก่อน",
    en: "Anyone may ask. People who are not signed in confirm their email first.",
  },
  "qset.mode.LOGIN": { th: "ต้องเข้าสู่ระบบ", en: "Signed-in people only" },
  "qset.mode.LOGIN.hint": { th: "ต้องเข้าสู่ระบบก่อนจึงถามได้", en: "A person signs in before asking." },
  "qset.mode.CLOSED": { th: "ปิดรับ", en: "Closed" },
  "qset.mode.CLOSED.hint": { th: "ปุ่มถามเจ้าหน้าที่ไม่แสดงบน Portal", en: "The Portal shows no way to ask." },
  "qset.review.legend": { th: "การส่งคำตอบ", en: "Sending answers" },
  "qset.review.off": { th: "ส่งทันที", en: "Send at once" },
  "qset.review.off.hint": { th: "คำตอบถึงผู้ถามทันทีที่เจ้าหน้าที่กดส่ง", en: "The asker gets the answer as soon as staff send it." },
  "qset.review.on": { th: "หัวหน้างานตรวจก่อนส่ง", en: "A supervisor reviews first" },
  "qset.review.on.hint": {
    th: "คำตอบของเจ้าหน้าที่รอหัวหน้างานอนุมัติ คำตอบของหัวหน้างานและผู้ดูแลระบบส่งทันที",
    en: "Answers by staff wait for a supervisor. Answers by supervisors and administrators are sent at once.",
  },
  "qset.save": { th: "บันทึกการตั้งค่าคำถาม", en: "Save question settings" },
  "qset.saving": { th: "กำลังบันทึก…", en: "Saving…" },
  "qset.saved": { th: "บันทึกแล้ว", en: "Saved" },
  "qset.error.forbidden": { th: "คุณไม่มีสิทธิ์บันทึกค่าตั้ง กรุณาเข้าสู่ระบบใหม่", en: "You are not allowed to save settings. Please sign in again." },
  "qset.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "Could not connect. Please try again." },
  "qset.error.generic": { th: "บันทึกไม่สำเร็จ กรุณาลองใหม่", en: "Could not save. Please try again." },
};
