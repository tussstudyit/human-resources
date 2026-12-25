-- CreateTable
CREATE TABLE "test_attempts" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "opensAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "questionCount" INTEGER NOT NULL,
    "skills" JSONB NOT NULL,
    "cameraRequired" BOOLEAN NOT NULL DEFAULT true,
    "startedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "submitReason" TEXT,
    "paper" JSONB,
    "score" INTEGER,
    "sessionHash" TEXT,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "supportNote" TEXT,
    "supportAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_answers" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "choice" INTEGER,
    "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_attempt_changes" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "detail" JSONB,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "test_attempt_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "test_attempts_status_expiresAt_idx" ON "test_attempts"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "test_attempts_candidateId_number_key" ON "test_attempts"("candidateId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "test_answers_attemptId_position_key" ON "test_answers"("attemptId", "position");

-- CreateIndex
CREATE INDEX "test_attempt_changes_attemptId_createdAt_idx" ON "test_attempt_changes"("attemptId", "createdAt");

-- AddForeignKey
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_answers" ADD CONSTRAINT "test_answers_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "test_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_attempt_changes" ADD CONSTRAINT "test_attempt_changes_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "test_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

