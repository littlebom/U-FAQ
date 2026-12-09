-- CreateIndex
CREATE INDEX "articles_created_by_id_idx" ON "articles"("created_by_id");

-- CreateIndex
CREATE INDEX "article_translations_updated_by_id_idx" ON "article_translations"("updated_by_id");
