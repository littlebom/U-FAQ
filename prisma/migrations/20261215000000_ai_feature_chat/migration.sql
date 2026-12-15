-- Spec 3 §5: the chatbot's text calls are counted apart from translation drafts.
-- This statement stays alone in its migration: PostgreSQL does not let a transaction use an enum value it added.
ALTER TYPE "AiFeature" ADD VALUE 'CHAT';
