-- AlterTable
ALTER TABLE "test_attempts" ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "lastSeenAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "test_events" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "durationMs" INTEGER,

    CONSTRAINT "test_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_photos" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "bytes" INTEGER NOT NULL,

    CONSTRAINT "test_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "test_events_attemptId_at_idx" ON "test_events"("attemptId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "test_events_attemptId_clientId_key" ON "test_events"("attemptId", "clientId");

-- CreateIndex
CREATE INDEX "test_photos_attemptId_at_idx" ON "test_photos"("attemptId", "at");

-- AddForeignKey
ALTER TABLE "test_events" ADD CONSTRAINT "test_events_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "test_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_photos" ADD CONSTRAINT "test_photos_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "test_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

