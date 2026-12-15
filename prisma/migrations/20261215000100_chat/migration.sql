-- Spec 3 §4: conversations with the chatbot, one row per question, and the articles an answer cited.

-- CreateEnum
CREATE TYPE "ChatOutcome" AS ENUM ('ANSWERED', 'NO_ANSWER', 'ERROR');

-- CreateEnum
CREATE TYPE "ChatFeedback" AS ENUM ('UP', 'DOWN');

-- CreateTable
CREATE TABLE "chat_conversations" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "token_hash" CHAR(64),
    "locale" "Locale" NOT NULL,
    "last_message_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "chat_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_turns" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "question" VARCHAR(500) NOT NULL,
    "standalone_query" VARCHAR(200),
    "outcome" "ChatOutcome" NOT NULL,
    "answer" TEXT,
    "feedback" "ChatFeedback",
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "chat_turns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_turn_sources" (
    "turn_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "locale" "Locale" NOT NULL,
    "title" VARCHAR(500) NOT NULL,
    "position" SMALLINT NOT NULL,

    CONSTRAINT "chat_turn_sources_pkey" PRIMARY KEY ("turn_id","article_id")
);

-- CreateIndex
CREATE INDEX "chat_conversations_user_id_last_message_at_idx" ON "chat_conversations"("user_id", "last_message_at");

-- CreateIndex
CREATE INDEX "chat_conversations_last_message_at_idx" ON "chat_conversations"("last_message_at");

-- CreateIndex
CREATE INDEX "chat_turns_conversation_id_created_at_idx" ON "chat_turns"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "chat_turns_outcome_created_at_idx" ON "chat_turns"("outcome", "created_at");

-- CreateIndex
CREATE INDEX "chat_turns_created_at_idx" ON "chat_turns"("created_at");

-- CreateIndex
CREATE INDEX "chat_turn_sources_article_id_idx" ON "chat_turn_sources"("article_id");

-- AddForeignKey
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_turns" ADD CONSTRAINT "chat_turns_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_turn_sources" ADD CONSTRAINT "chat_turn_sources_turn_id_fkey" FOREIGN KEY ("turn_id") REFERENCES "chat_turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_turn_sources" ADD CONSTRAINT "chat_turn_sources_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
