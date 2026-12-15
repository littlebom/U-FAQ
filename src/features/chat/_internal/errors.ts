import { AppError } from "@/shared/lib/utils/errors";

/** The chatbot's own refusals (plan 3A decision 6). The messages are Thai, as every API message of the project is. */
export const chatErrors = {
  disabled: () => new AppError("CHAT_DISABLED", "ขณะนี้ chatbot ปิดอยู่", 404),
  full: () => new AppError("CONVERSATION_FULL", "บทสนทนานี้ครบจำนวนคำถามแล้ว กรุณาเริ่มบทสนทนาใหม่", 409),
  budget: () => new AppError("CHAT_BUDGET_REACHED", "chatbot ปิดชั่วคราว กรุณาลองใหม่พรุ่งนี้", 503),
  notAnswered: () => new AppError("NOT_ANSWERED", "ให้คะแนนได้เฉพาะคำตอบของ chatbot", 409),
};

/** The per-person limit refused the question. `unavailable`: the counter itself could not be reached. */
export class ChatLimitError extends Error {
  constructor(
    public readonly retryAfterSec: number,
    public readonly unavailable: boolean,
  ) {
    super("chat rate limit");
    this.name = "ChatLimitError";
  }
}
