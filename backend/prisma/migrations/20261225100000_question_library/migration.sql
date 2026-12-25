-- Tests set up earlier keep blueprint NULL and are drawn as before.
ALTER TABLE "job_tests" ADD COLUMN "blueprint" JSONB, ADD COLUMN "sourceHash" TEXT;
ALTER TABLE "test_attempts" ADD COLUMN "blueprint" JSONB;

-- CreateTable
CREATE TABLE "job_analyses" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "errorCode" TEXT,
    "model" TEXT,
    "level" TEXT NOT NULL,
    "skills" JSONB NOT NULL,
    "dropped" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_analyses_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "job_analyses_jobId_key" ON "job_analyses"("jobId");
ALTER TABLE "job_analyses" ADD CONSTRAINT "job_analyses_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
