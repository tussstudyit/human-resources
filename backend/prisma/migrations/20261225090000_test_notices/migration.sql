-- AlterTable
ALTER TABLE "test_attempts" ADD COLUMN     "photosRemovedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "test_notices" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "forAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "detail" TEXT NOT NULL DEFAULT '',
    "token" TEXT,
    "tries" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_notices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "test_notices_status_updatedAt_idx" ON "test_notices"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "test_notices_attemptId_kind_forAt_key" ON "test_notices"("attemptId", "kind", "forAt");

-- AddForeignKey
ALTER TABLE "test_notices" ADD CONSTRAINT "test_notices_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "test_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

