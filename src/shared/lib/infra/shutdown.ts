/**
 * จุดลงทะเบียน "ปิดตอนเลิกทำงาน" (R11)
 *
 * BullMQ worker เปิดใน `src/instrumentation.ts` (ใน bundle ของ Next) แต่สัญญาณ
 * SIGTERM/SIGINT ถูกจับที่ `server.ts` ซึ่งโหลดนอก Next — สองฝั่งมองเห็นกันได้ทางเดียว
 * คือ `globalThis` (โปรเซสเดียวกัน) · Turbopack ยังทำ module นี้ซ้ำต่อ route entry อีก
 * ตัวแปรระดับโมดูลจึงใช้ไม่ได้ (แบบเดียวกับ hooks/*.ts และ queue/embedding.queue.ts)
 *
 * **ห้าม import อะไรเลย** — server.ts โหลดไฟล์นี้ตรง ๆ ผ่าน Node และ `server-only`
 * หรือ barrel `/server` ของ feature ใดก็ตามบนเส้นทางนี้ทำให้เซิร์ฟเวอร์ไม่ขึ้น
 * (`deps:check` → server imports ตรวจไว้)
 */

export type ShutdownHook = () => Promise<void> | void;

export interface ShutdownResult {
  closed: string[];
  failed: string[];
  timedOut: string[];
}

const g = globalThis as unknown as { __ufaqShutdownHooks?: Map<string, ShutdownHook> };

/** อ่านจาก globalThis ทุกครั้ง — ห้าม cache ไว้ระดับโมดูล */
function hooks(): Map<string, ShutdownHook> {
  return (g.__ufaqShutdownHooks ??= new Map());
}

/**
 * ลงทะเบียนงานปิด · ใช้ชื่อเป็นคีย์ — ลงซ้ำชื่อเดิม (HMR, module instance ที่สอง)
 * แทนของเดิม ไม่ปิดซ้อนสองรอบ
 */
export function registerShutdownHook(name: string, fn: ShutdownHook): void {
  hooks().set(name, fn);
}

/**
 * เรียกทุก hook พร้อมกัน · ตัวที่ค้างเกิน `timeoutMs` ถูกปล่อยทิ้ง (ผู้เรียกมีเพดาน
 * ของตัวเอง) และตัวที่ล้มไม่หยุดตัวอื่น
 */
export async function runShutdownHooks(timeoutMs: number): Promise<ShutdownResult> {
  const result: ShutdownResult = { closed: [], failed: [], timedOut: [] };
  const entries = [...hooks().entries()];
  if (entries.length === 0) return result;

  const TIMED_OUT = Symbol("timedOut");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
  });

  await Promise.all(
    entries.map(async ([name, fn]) => {
      try {
        const outcome = await Promise.race([Promise.resolve().then(fn), deadline]);
        (outcome === TIMED_OUT ? result.timedOut : result.closed).push(name);
      } catch {
        result.failed.push(name);
      }
    }),
  );
  clearTimeout(timer);
  return result;
}

/** ใช้ในเทสต์เท่านั้น */
export function __resetShutdownHooksForTest(): void {
  hooks().clear();
}
