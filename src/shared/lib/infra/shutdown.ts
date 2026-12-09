/**
 * จุดลงทะเบียน "ปิดตอนเลิกทำงาน"
 *
 * BullMQ worker เปิดเฉพาะใน process แยก `worker.ts` ซึ่งจับสัญญาณ SIGTERM/SIGINT แล้วเรียก
 * `runShutdownHooks` ส่วนเว็บแอปแค่ใส่งานเข้าคิว ไม่เปิด worker · hook เก็บไว้ที่ `globalThis`
 * เพราะ Turbopack ทำ module นี้ซ้ำต่อ route entry ตัวแปรระดับโมดูลจึงใช้ไม่ได้
 *
 * **ห้าม import อะไรเลย** — ไฟล์นี้ต้องโหลดได้โดยไม่พึ่ง `server-only` หรือโค้ดของ feature ใด ๆ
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
