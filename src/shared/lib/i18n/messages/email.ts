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
  "email.questionVerify.subject": { th: "ยืนยันคำถามของคุณถึง {siteName}", en: "Confirm your question to {siteName}" },
  "email.questionVerify.intro": {
    th: "เราได้รับคำถาม \"{title}\" กดปุ่มด้านล่างเพื่อยืนยันว่าอีเมลนี้เป็นของคุณ แล้วเจ้าหน้าที่จะเริ่มดำเนินการ",
    en: "We have your question \"{title}\". Use the button below to confirm this email address is yours; staff start on it after that.",
  },
  "email.questionVerify.action": { th: "เปิดคำถามเพื่อยืนยัน", en: "Open the question to confirm" },
  "email.questionVerify.keep": {
    th: "เก็บอีเมลนี้ไว้ ลิงก์เดียวกันนี้ใช้ติดตามคำถามและอ่านคำตอบ",
    en: "Keep this email: the same link shows the progress of your question and its answer.",
  },
  "email.questionVerify.expiry": {
    th: "คำถามที่ไม่ได้ยืนยันภายใน {days} วันจะถูกลบ",
    en: "A question that is not confirmed within {days} days is deleted.",
  },
  "email.questionVerify.ignore": {
    th: "ถ้าคุณไม่ได้ส่งคำถามนี้ ไม่ต้องทำอะไร",
    en: "If you did not send this question, you can ignore this email.",
  },
  "email.questionReceived.subject": { th: "เราได้รับคำถาม #{number} แล้ว", en: "We received your question #{number}" },
  "email.questionReceived.intro": {
    th: "{siteName} ได้รับคำถาม \"{title}\" แล้ว เลขอ้างอิงคือ #{number}",
    en: "{siteName} has your question \"{title}\". Its reference number is #{number}.",
  },
  "email.questionReceived.action": { th: "ติดตามคำถาม", en: "Follow your question" },
  "email.questionReceived.next": {
    th: "เมื่อเจ้าหน้าที่ตอบ เราจะส่งอีเมลถึงคุณอีกครั้ง",
    en: "We will email you again when staff have answered.",
  },
  "email.questionNew.subject": { th: "มีคำถามใหม่ #{number} รอมอบหมาย", en: "New question #{number} is waiting to be assigned" },
  "email.questionNew.intro": {
    th: "มีคำถามใหม่ใน {siteName}: \"{title}\" (#{number})",
    en: "There is a new question in {siteName}: \"{title}\" (#{number}).",
  },
  "email.questionNew.action": { th: "เปิดคำถาม", en: "Open the question" },
  "email.questionNew.note": {
    th: "อีเมลนี้ส่งถึงหัวหน้างานทุกคน",
    en: "This email goes to every supervisor.",
  },
  "email.questionAssigned.subject": { th: "คำถาม #{number} ถูกมอบหมายให้คุณ", en: "Question #{number} was assigned to you" },
  "email.questionAssigned.intro": {
    th: "คุณได้รับมอบหมายให้ตอบคำถามใน {siteName}: \"{title}\" (#{number})",
    en: "You were assigned a question in {siteName}: \"{title}\" (#{number}).",
  },
  "email.questionAssigned.note": { th: "หมายเหตุจากหัวหน้างาน: {note}", en: "Note from the supervisor: {note}" },
  "email.questionAssigned.action": { th: "เปิดคำถาม", en: "Open the question" },
  "email.questionReview.subject": { th: "คำตอบของคำถาม #{number} รอตรวจ", en: "The answer to question #{number} is waiting for review" },
  "email.questionReview.intro": {
    th: "คำตอบของคำถาม \"{title}\" (#{number}) ใน {siteName} รอหัวหน้างานตรวจก่อนส่งถึงผู้ถาม",
    en: "The answer to \"{title}\" (#{number}) in {siteName} is waiting for a supervisor's review before it goes to the asker.",
  },
  "email.questionReview.action": { th: "เปิดเพื่อตรวจ", en: "Open to review" },
  "email.questionAnswered.subject": { th: "คำถาม #{number} ของคุณได้รับคำตอบแล้ว", en: "Your question #{number} has been answered" },
  "email.questionAnswered.intro": {
    th: "เจ้าหน้าที่ของ {siteName} ตอบคำถาม \"{title}\" แล้ว",
    en: "The staff of {siteName} answered your question \"{title}\".",
  },
  "email.questionAnswered.answer": { th: "คำตอบ:", en: "Answer:" },
  "email.questionAnswered.action": { th: "เปิดดูคำถามและคำตอบ", en: "Open the question and the answer" },
  "email.questionClosed.subject": { th: "คำถาม #{number} ของคุณถูกปิดแล้ว", en: "Your question #{number} was closed" },
  "email.questionClosed.intro": {
    th: "เจ้าหน้าที่ของ {siteName} ปิดคำถาม \"{title}\" โดยไม่มีคำตอบ",
    en: "The staff of {siteName} closed your question \"{title}\" without an answer.",
  },
  "email.questionClosed.note": { th: "ข้อความจากเจ้าหน้าที่: {note}", en: "Message from our staff: {note}" },
  "email.questionClosed.again": {
    th: "หากยังต้องการความช่วยเหลือ คุณส่งคำถามใหม่ได้",
    en: "If you still need help, you can send a new question.",
  },
  "email.questionClosed.action": { th: "เปิดดูคำถาม", en: "Open the question" },
};
