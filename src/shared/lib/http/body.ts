import { errors } from "@/shared/lib/utils/errors";

/** The JSON body of an API request. A body that is not JSON is the caller's mistake (400), not a server fault. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw errors.badRequest("เนื้อหาของคำขอไม่ใช่ JSON ที่ถูกต้อง");
  }
}
