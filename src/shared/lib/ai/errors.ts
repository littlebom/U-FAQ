/**
 * A model answer that cannot be used (cut off, filtered, empty). Its message names the reason only, never the text of
 * the prompt or the answer, so callers may log it and keep it as a job's failure reason (plan 1E decision 13).
 */
export class AiAnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiAnswerError";
  }
}
