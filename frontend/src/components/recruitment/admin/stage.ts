import type { Candidate } from "@/types/recruitment";

export const stages = {
  pending: ["Đang chấm", "blue"],
  review: ["Cần xem xét", "amber"],
  evaluated: ["Đã đánh giá", "blue"],
  interview: ["Đã hẹn lịch", "green"],
  talentPool: ["Kho nhân tài", "purple"],
  rejected: ["Lỗi xử lý", "red"],
  declined: ["Đã từ chối", "gray"],
} as const;

export function profile(row: Candidate) {
  return Array.isArray(row.parsedSkillsJson) ? null : row.parsedSkillsJson;
}

export function stage(row: Candidate): keyof typeof stages {
  const data = profile(row);
  const meeting = data?.interviewSchedule;
  if (data?.rejection?.status === "REJECTED") return "declined";
  if (
    meeting &&
    !["CANCELLED", "COMPLETED"].includes(meeting.status || "") &&
    (meeting.googleMeetUrl || meeting.status === "SCHEDULED")
  )
    return "interview";
  if (data?.talentPool?.tier) return "talentPool";
  if (row.aiStatus === "PENDING") return "pending";
  if (row.aiStatus === "FAILED") return "rejected";
  if (
    data?.evaluation?.status === "NEEDS_REVIEW" &&
    data.evaluation.approvalStatus !== "APPROVED"
  )
    return "review";
  return "evaluated";
}

/** The name and colour of a stage, telling apart who turned someone down. */
export function stageLabel(row: Candidate): readonly [string, string] {
  return profile(row)?.rejection?.scenario === "TEST_NOT_TAKEN"
    ? ["Tự loại do quá hạn làm bài", "gray"]
    : stages[stage(row)];
}
