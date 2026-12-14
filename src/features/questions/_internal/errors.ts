import { AppError } from "@/shared/lib/utils/errors";

/** Someone changed the question since the page read it: the person reloads (spec 2 §5). */
export const conflict = () => new AppError("QUESTION_CONFLICT", "มีผู้ดำเนินการกับคำถามนี้ไปแล้ว กรุณาโหลดหน้าใหม่", 409);

/** The question already has its FAQ article (plan 2D decision 6). */
export const alreadyConverted = () => new AppError("ALREADY_CONVERTED", "คำถามนี้ถูกแปลงเป็นบทความแล้ว", 409);
