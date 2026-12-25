ALTER TABLE "candidates" ADD COLUMN "awaitingTest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "job_tests" ADD COLUMN "passPercent" INTEGER NOT NULL DEFAULT 60;
ALTER TABLE "test_attempts" ADD COLUMN "passPercent" INTEGER NOT NULL DEFAULT 60, ADD COLUMN "decision" TEXT;
ALTER TABLE "test_questions" ADD COLUMN "explanation" TEXT;
CREATE INDEX "candidates_awaitingTest_idx" ON "candidates"("awaitingTest") WHERE "awaitingTest";
