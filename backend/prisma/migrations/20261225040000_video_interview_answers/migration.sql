-- AlterTable
ALTER TABLE "interview_sessions" ADD COLUMN     "alternative" TEXT,
ADD COLUMN     "alternativeAt" TIMESTAMP(3),
ADD COLUMN     "alternativeNote" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledBy" TEXT,
ADD COLUMN     "submittedAt" TIMESTAMP(3);

