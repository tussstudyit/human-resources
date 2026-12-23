-- Ensure employee_skills exists cleanly on both fresh and existing databases
CREATE TABLE IF NOT EXISTS "employee_skills" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "user_id" TEXT NOT NULL,
    "skill_name" TEXT NOT NULL,
    "current_level" INTEGER DEFAULT 1,
    "required_level" INTEGER DEFAULT 3,
    "created_at" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "employee_skills_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'employee_skills_user_id_fkey'
    ) THEN
        ALTER TABLE "employee_skills"
        ADD CONSTRAINT "employee_skills_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- Knowledge Base Documents (LangChain RAG)
CREATE TABLE IF NOT EXISTS "knowledge_documents" (
    "id" TEXT NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT 'INTERNAL',
    "content" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "chunkCount" INTEGER NOT NULL DEFAULT 0,
    "indexedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "knowledge_documents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "knowledge_documents_sourceCode_key" ON "knowledge_documents"("sourceCode");
CREATE INDEX IF NOT EXISTS "knowledge_documents_category_audience_idx" ON "knowledge_documents"("category", "audience");

-- Knowledge Base Vector Chunks (Persisted Embeddings)
CREATE TABLE IF NOT EXISTS "knowledge_chunks" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[],
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "knowledge_chunks_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "knowledge_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "knowledge_chunks_documentId_chunkIndex_idx" ON "knowledge_chunks"("documentId", "chunkIndex");

-- FAQ Items with Semantic Embeddings
CREATE TABLE IF NOT EXISTS "faq_items" (
    "id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT 'INTERNAL',
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "embedding" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[],
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "faq_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "faq_items_category_audience_idx" ON "faq_items"("category", "audience");

-- Employee Survey Submissions
CREATE TABLE IF NOT EXISTS "survey_submissions" (
    "id" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "employeeEmail" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "enpsScore" INTEGER NOT NULL,
    "textAnswer" TEXT NOT NULL,
    "aiCategory" TEXT NOT NULL,
    "sentimentScore" DOUBLE PRECISION NOT NULL,
    "burnoutRisk" TEXT NOT NULL,
    "actionRecommendation" TEXT NOT NULL,
    "kbPolicyCited" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ANALYZED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "survey_submissions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "survey_submissions_employeeEmail_createdAt_idx" ON "survey_submissions"("employeeEmail", "createdAt");

-- Semi-Automatic AI Action Proposals (Human-in-the-loop before n8n dispatch)
CREATE TABLE IF NOT EXISTS "ai_action_proposals" (
    "id" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "targetName" TEXT NOT NULL,
    "targetEmail" TEXT NOT NULL,
    "department" TEXT,
    "title" TEXT NOT NULL,
    "aiSummary" TEXT NOT NULL,
    "kbCitations" JSONB,
    "draftSubject" TEXT,
    "draftBody" TEXT,
    "payload" JSONB NOT NULL,
    "webhookPath" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "executionResult" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_action_proposals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ai_action_proposals_module_status_createdAt_idx" ON "ai_action_proposals"("module", "status", "createdAt");
