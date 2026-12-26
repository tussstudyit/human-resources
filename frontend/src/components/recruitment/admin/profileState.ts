import type { ExamResult } from '@/types/assessment';
import type { Candidate, EvaluationHistory } from '@/types/recruitment';
import { profile } from './stage';

export type Situation =
  | 'closed'
  | 'upcoming'
  | 'sending'
  | 'unclear'
  | 'held'
  | 'scoring'
  | 'awaitingTest'
  | 'test'
  | 'unscored'
  | 'approve'
  | 'ready';

const HOUR = 3_600_000;
export const deliveries = (run?: EvaluationHistory) =>
  run?.events.filter((e) => e.type === 'DELIVERY_REQUESTED') ?? [];

export function meetingOf(candidate: Candidate) {
  const slot = profile(candidate)?.interviewSchedule;
  return slot &&
    !['COMPLETED', 'CANCELLED'].includes(slot.status || '') &&
    (slot.googleMeetUrl || slot.status === 'SCHEDULED')
    ? slot
    : undefined;
}
export const isApproved = (candidate: Candidate) =>
  profile(candidate)?.evaluation?.approvalStatus === 'APPROVED';

/** Where this person stands: the one thing the profile puts in front of HR. */
export function situation(
  candidate: Candidate,
  test: ExamResult | undefined,
  run: EvaluationHistory | undefined,
  now = Date.now(),
): Situation {
  const data = profile(candidate);
  if (data?.rejection?.status === 'REJECTED' || data?.talentPool?.tier)
    return 'closed';
  const meeting = meetingOf(candidate);
  if (meeting && !(Date.parse(meeting.time || '') + HOUR <= now))
    return 'upcoming';
  const mails = deliveries(run).map((e) => String(e.data.status));
  if (mails.some((s) => s === 'PENDING' || s === 'PROCESSING'))
    return 'sending';
  if (mails.includes('UNKNOWN')) return 'unclear';
  if (meeting) return 'held';
  if (candidate.aiStatus === 'PENDING') return 'scoring';
  if (test) return test.attemptId ? 'test' : 'awaitingTest';
  if (isApproved(candidate)) return 'ready';
  return candidate.matchScore == null ? 'unscored' : 'approve';
}

/** Why no rejection or talent pool mail can go out now; empty when it can. */
export function turnDownBlock(
  state: Situation,
  candidate: Candidate,
  test: ExamResult | undefined,
) {
  if (state === 'closed') return 'Hồ sơ đã đóng.';
  if (state === 'upcoming') return 'Chờ buổi phỏng vấn kết thúc.';
  if (state === 'sending') return 'Đang có thư được gửi.';
  if (state === 'unclear') return 'Cần đối chiếu thư đã gửi trước.';
  if (state === 'scoring') return 'Chờ chấm CV xong.';
  if (state !== 'held' && test?.attemptId && test.state !== 'MISSED') {
    if (test.state !== 'SUBMITTED') return 'Ứng viên còn hạn làm bài thi.';
    if (test.decision !== 'NOT_PASSED')
      return 'Cần xác nhận bài thi không đạt trước.';
  }
  if (!isApproved(candidate)) return 'Cần duyệt kết quả CV trước.';
  return '';
}

export function deliveryText(event: EvaluationHistory['events'][number]) {
  const status = String(event.data.status);
  const code = (event.data.metadata as { errorCode?: string } | undefined)
    ?.errorCode;
  const options = event.data.options as { decision?: string } | undefined;
  const action =
    event.data.action === 'INTERVIEW'
      ? 'Thư mời phỏng vấn'
      : options?.decision === 'REJECT'
        ? 'Thư từ chối'
        : 'Thư lưu kho nhân tài';
  const text =
    status === 'SENT'
      ? 'máy chủ thư đã tiếp nhận.'
      : status === 'UNKNOWN'
        ? 'chưa xác nhận. Kiểm tra Calendar và thư đã gửi trước khi xử lý tiếp.'
        : status === 'FAILED'
          ? code === 'SLOT_BUSY'
            ? 'lịch bận. Vui lòng chọn giờ khác.'
            : code === 'CALENDAR_UNAVAILABLE'
              ? 'không đọc được lịch bận. Kiểm tra quyền chia sẻ lịch.'
              : 'không gửi được. Hãy kiểm tra cấu hình và thử lại.'
          : 'đang xử lý…';
  return `${action}: ${text}`;
}
