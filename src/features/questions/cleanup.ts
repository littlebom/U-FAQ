import "server-only";

/**
 * A small public module of the questions feature for the auth feature's account deletion (spec 2 §9). It reaches
 * only shared code (Prisma, the file store, the logger), never auth or a component, so importing it from auth makes
 * no cycle at module load.
 */
export { deleteQuestions, deleteQuestionsOfUser } from "./_internal/cleanup";
