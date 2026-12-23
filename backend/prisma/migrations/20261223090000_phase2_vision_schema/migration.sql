ALTER TABLE "users"
ADD COLUMN "faceDescriptor" DOUBLE PRECISION[] NOT NULL DEFAULT ARRAY[]::DOUBLE PRECISION[],
ADD COLUMN "faceEnrolledAt" TIMESTAMP(3);

ALTER TABLE "certifications"
ADD COLUMN "imageUrl" TEXT,
ADD COLUMN "verificationMode" TEXT NOT NULL DEFAULT 'MANUAL',
ADD COLUMN "approvalStatus" TEXT NOT NULL DEFAULT 'APPROVED';

CREATE TABLE "attendance_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "checkType" TEXT NOT NULL DEFAULT 'CHECK_IN',
    "status" TEXT NOT NULL DEFAULT 'ON_TIME',
    "confidenceScore" DOUBLE PRECISION NOT NULL,
    "livenessPassed" BOOLEAN NOT NULL DEFAULT false,
    "snapshotUrl" TEXT,
    "note" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "attendance_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "attendance_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "attendance_logs_userId_createdAt_idx" ON "attendance_logs"("userId", "createdAt");
CREATE INDEX "attendance_logs_status_idx" ON "attendance_logs"("status");

CREATE TABLE "candidate_vision_checks" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "faceDetected" BOOLEAN NOT NULL DEFAULT false,
    "singlePerson" BOOLEAN NOT NULL DEFAULT true,
    "lightingOk" BOOLEAN NOT NULL DEFAULT true,
    "summaryNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "candidate_vision_checks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "candidate_vision_checks_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "candidate_vision_checks_candidateId_createdAt_idx" ON "candidate_vision_checks"("candidateId", "createdAt");
