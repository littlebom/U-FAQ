import type { Message } from "../messages";

/** The chatbot (spec 3). This slice starts with the card in /admin/settings; plans 3B and 3C add to it. */
export const MESSAGES: Record<string, Message> = {
  "cset.title": { th: "Chatbot", en: "Chatbot" },
  "cset.hint": {
    th: "ผู้ช่วยอัตโนมัติที่ตอบจากบทความที่เผยแพร่แล้ว ข้อความของผู้ใช้ถูกส่งให้ผู้ให้บริการ AI ประมวลผล ควรระบุเรื่องนี้ในนโยบายความเป็นส่วนตัวก่อนเปิด",
    en: "An automatic assistant that answers from published articles. People's messages are sent to the AI provider, so say so in the privacy policy before switching it on.",
  },
  "cset.enabled": { th: "เปิดใช้ chatbot", en: "Switch the chatbot on" },
  "cset.enabled.hint": { th: "เมื่อปิด ปุ่ม chatbot จะไม่แสดงใน Portal", en: "When off, the chatbot button is not shown in the Portal." },
  "cset.limit": { th: "จำนวนคำถามสูงสุดต่อวัน", en: "Questions per day" },
  "cset.limit.hint": {
    th: "รวมทุกคนทั้งระบบ เมื่อถึงจำนวนนี้ chatbot ปิดชั่วคราวจนถึงเที่ยงคืน (1 ถึง 100,000)",
    en: "For the whole site. At this number the chatbot closes until midnight, Bangkok time (1 to 100,000).",
  },
  "cset.save": { th: "บันทึกการตั้งค่า Chatbot", en: "Save chatbot settings" },
  "cset.saving": { th: "กำลังบันทึก…", en: "Saving…" },
  "cset.saved": { th: "บันทึกแล้ว", en: "Saved" },
  "cset.error.limit": { th: "จำนวนต้องเป็นเลขจำนวนเต็มตั้งแต่ 1 ถึง 100,000", en: "Enter a whole number from 1 to 100,000." },
  "cset.error.forbidden": { th: "คุณไม่มีสิทธิ์แก้ค่านี้ กรุณาเข้าสู่ระบบใหม่", en: "You may not change this. Please sign in again." },
  "cset.error.network": { th: "เชื่อมต่อไม่ได้ กรุณาลองใหม่", en: "Could not connect. Please try again." },
  "cset.error.generic": { th: "บันทึกไม่สำเร็จ กรุณาลองใหม่", en: "Could not save. Please try again." },
};
