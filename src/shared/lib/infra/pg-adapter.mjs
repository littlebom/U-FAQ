import { PrismaPg } from "@prisma/adapter-pg";

// .mjs: seeds and scripts under prisma/ and scripts/ run outside Next, some with plain node.

/**
 * ไม่มี URL แล้ว pg จะต่อ localhost กับ DB ชื่อเดียวกับผู้ใช้เครื่องโดยไม่บอกอะไร ซึ่งอาจเป็น DB ที่ใช้งานอยู่
 * ชี้ไปพอร์ตที่ต่อไม่ได้แทน: `next build` ยัง import client ได้ ส่วน query จะล้มชัด ๆ
 */
const UNSET_URL = "postgresql://unset:unset@127.0.0.1:5/database_url_is_not_set";

/**
 * Every session runs in UTC. adapter-pg sends a JS Date as UTC wall time with no zone, and PostgreSQL reads a zone-less
 * value in the session's zone: on a server set to Asia/Bangkok a time written by Prisma would be stored 7 hours early,
 * and would disagree with SQL now(). `options` is a start-up parameter; node-postgres takes it from this object as long
 * as DATABASE_URL carries no `options=` parameter of its own (a URL parameter would win: do not add one).
 */
const UTC_SESSION = "-c TimeZone=UTC";

/**
 * ฐานที่เข้ารหัสด้วยใบรับรองที่ออกเอง — ต้องบอกให้ชัดว่ายอมรับ
 *
 * `sslmode=require` แปลไม่เหมือนกันสองไดรเวอร์ที่โปรเจกต์นี้ใช้พร้อมกัน:
 *   prisma migrate (Rust engine)  → เข้ารหัส **ไม่ตรวจ** ใบรับรอง
 *   แอปตอนรัน (adapter-pg / node-postgres) → เข้ารหัส **และตรวจ**
 *
 * บนเครื่องที่ Postgres เปิด TLS ด้วยใบ self-signed ตัว migration จึง
 * ลงครบแต่ query ตอนรันล้มทั้งหมดด้วย "self-signed certificate" — และล้มแบบเงียบ
 * เพราะผู้เรียกหลายที่ catch แล้วคืนค่าว่าง หน้าเว็บจึงขึ้น 200 พร้อมข้อมูลเปล่า
 *
 * ตั้งค่าเป็น env แยกแทนการใส่ `sslmode=no-verify` ลงใน DATABASE_URL เพราะค่านั้น
 * Rust engine ไม่รู้จัก จะทำให้ `prisma migrate` ล้มแทน · แยกกันจึงถูกทั้งสองฝั่ง
 *
 * ใช้เมื่อลิงก์ไม่เคยออกนอกเครื่องเท่านั้น (docker network ที่ตั้ง internal: true)
 * ถ้าวันหนึ่งฐานย้ายไปคนละเครื่อง ต้องเปลี่ยนเป็นใบจริง + verify-full ไม่ใช่คงค่านี้ไว้
 *
 * ต้องถอด sslmode ออกจากสตริงด้วย ไม่ใช่แค่ส่ง ssl เพิ่ม — node-postgres แปลง
 * sslmode ในสตริงเป็น ssl config **ทับ** ค่าที่ส่งมาเป็นออบเจ็กต์ การส่งทั้งสอง
 * อย่างพร้อมกันจึงเหมือนไม่ได้ส่งอะไรเลย (อาการ: ยังล้มด้วย self-signed
 * certificate ทั้งที่ตั้ง rejectUnauthorized: false ไว้แล้ว)
 * DATABASE_URL เดิมไม่ถูกแตะ — prisma migrate ยังอ่านค่าที่มี sslmode ตามเดิม
 */
export function pgAdapterConfig(url, env = process.env) {
  const raw = url?.trim() || UNSET_URL;
  if (env.DATABASE_SSL_NO_VERIFY !== "true") return { connectionString: raw, options: UTC_SESSION };
  return {
    connectionString: raw.replace(/([?&])sslmode=[^&]*(&|$)/, "$1").replace(/[?&]$/, ""),
    ssl: { rejectUnauthorized: false },
    options: UTC_SESSION,
  };
}

/** Adapter ของแอป: ไม่มี URL ตอน build ได้ ส่วน query จะล้มที่พอร์ตปิด */
export function createPgAdapter(url) {
  return new PrismaPg(pgAdapterConfig(url));
}

/** Adapter ของ seed และสคริปต์: ล้มทันทีเมื่อไม่มี URL ก่อนทำอะไรกับฐาน */
export function createScriptPgAdapter(url, name = "DATABASE_URL") {
  if (!url?.trim()) throw new Error(`${name} is not set: refusing to connect to the default database`);
  return createPgAdapter(url);
}
