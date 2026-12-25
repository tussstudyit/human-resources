-- CreateTable
CREATE TABLE "test_questions" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "textKey" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "correct" INTEGER NOT NULL,
    "skill" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'HR',
    "aiAgrees" BOOLEAN,
    "aiAnswer" INTEGER,
    "createdBy" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_tests" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "questionCount" INTEGER NOT NULL DEFAULT 20,
    "durationMinutes" INTEGER NOT NULL DEFAULT 30,
    "openAfterDays" INTEGER NOT NULL DEFAULT 1,
    "closeAfterDays" INTEGER NOT NULL DEFAULT 3,
    "skills" JSONB NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_tests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "test_questions_textKey_key" ON "test_questions"("textKey");

-- CreateIndex
CREATE INDEX "test_questions_status_skill_idx" ON "test_questions"("status", "skill");

-- CreateIndex
CREATE UNIQUE INDEX "job_tests_jobId_key" ON "job_tests"("jobId");

-- AddForeignKey
ALTER TABLE "job_tests" ADD CONSTRAINT "job_tests_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

