-- Spec 2 §4: questions, their attachments and their history. articles.source_question_id has existed since spec 1;
-- its foreign key arrives here, with the table it points to.

-- CreateEnum
CREATE TYPE "QuestionStatus" AS ENUM ('PENDING_VERIFY', 'OPEN', 'ASSIGNED', 'IN_REVIEW', 'ANSWERED', 'CLOSED');

-- CreateEnum
CREATE TYPE "QuestionCloseReason" AS ENUM ('SPAM', 'DUPLICATE', 'OUT_OF_SCOPE', 'OTHER');

-- CreateEnum
CREATE TYPE "QuestionEmailStatus" AS ENUM ('NONE', 'PENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "QuestionEventType" AS ENUM ('CREATED', 'VERIFIED', 'ASSIGNED', 'SUBMITTED', 'RETURNED', 'ANSWERED', 'CLOSED', 'UNASSIGNED', 'EMAIL_FAILED', 'EMAIL_RESENT', 'CONVERTED');

-- CreateTable
CREATE TABLE "questions" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "status" "QuestionStatus" NOT NULL,
    "locale" "Locale" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" TEXT NOT NULL,
    "category_id" UUID,
    "asker_name" VARCHAR(100) NOT NULL,
    "asker_email" VARCHAR(320) NOT NULL,
    "user_id" UUID,
    "verified_at" TIMESTAMPTZ,
    "assigned_to_id" UUID,
    "assigned_by_id" UUID,
    "assigned_at" TIMESTAMPTZ,
    "answer_html" TEXT,
    "answered_by_id" UUID,
    "answered_at" TIMESTAMPTZ,
    "review_note" VARCHAR(1000),
    "closed_reason" "QuestionCloseReason",
    "closed_note" VARCHAR(1000),
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ,
    "answer_email_status" "QuestionEmailStatus" NOT NULL DEFAULT 'NONE',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_attachments" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "file_name" VARCHAR(150) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "storage_key" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "question_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_events" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "actor_id" UUID,
    "type" "QuestionEventType" NOT NULL,
    "note" VARCHAR(1000),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "question_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "questions_number_key" ON "questions"("number");

-- CreateIndex
CREATE INDEX "questions_status_created_at_idx" ON "questions"("status", "created_at");

-- CreateIndex
CREATE INDEX "questions_assigned_to_id_status_idx" ON "questions"("assigned_to_id", "status");

-- CreateIndex
CREATE INDEX "questions_user_id_created_at_idx" ON "questions"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "questions_asker_email_idx" ON "questions"("asker_email");

-- CreateIndex
CREATE INDEX "questions_category_id_idx" ON "questions"("category_id");

-- CreateIndex
CREATE INDEX "questions_assigned_by_id_idx" ON "questions"("assigned_by_id");

-- CreateIndex
CREATE INDEX "questions_answered_by_id_idx" ON "questions"("answered_by_id");

-- CreateIndex
CREATE INDEX "questions_closed_by_id_idx" ON "questions"("closed_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "question_attachments_storage_key_key" ON "question_attachments"("storage_key");

-- CreateIndex
CREATE INDEX "question_attachments_question_id_idx" ON "question_attachments"("question_id");

-- CreateIndex
CREATE INDEX "question_events_question_id_created_at_idx" ON "question_events"("question_id", "created_at");

-- CreateIndex
CREATE INDEX "question_events_actor_id_idx" ON "question_events"("actor_id");

-- CreateIndex
CREATE INDEX "articles_source_question_id_idx" ON "articles"("source_question_id");

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_source_question_id_fkey" FOREIGN KEY ("source_question_id") REFERENCES "questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_answered_by_id_fkey" FOREIGN KEY ("answered_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_attachments" ADD CONSTRAINT "question_attachments_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_events" ADD CONSTRAINT "question_events_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_events" ADD CONSTRAINT "question_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
