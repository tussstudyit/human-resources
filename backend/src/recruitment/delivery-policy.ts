import { BadRequestException, ConflictException } from '@nestjs/common';
import { isEmail, isISO8601 } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { recruitmentClosed } from './candidate-stage.js';

export function scheduleOptions(input: Record<string, unknown>) {
  const { start, interviewer, interviewType } = input;
  if (
    typeof start !== 'string' ||
    !isISO8601(start, { strict: true }) ||
    !/(Z|[+-]\d\d:\d\d)$/.test(start) ||
    !(Date.parse(start) > Date.now())
  )
    throw new BadRequestException(
      'Vui lòng chọn giờ phỏng vấn trong tương lai.',
    );
  if (typeof interviewer !== 'string' || !isEmail(interviewer))
    throw new BadRequestException('Cần email người phỏng vấn hợp lệ.');
  if (!['ONLINE', 'OFFLINE'].includes(String(interviewType)))
    throw new BadRequestException('Hình thức phỏng vấn không hợp lệ.');
  return {
    interviewType,
    start: new Date(start).toISOString(),
    end: new Date(Date.parse(start) + 3600000).toISOString(),
    interviewer: interviewer.toLowerCase(),
  };
}

export function hasMeeting(data: any) {
  const meeting = data?.interviewSchedule;
  return (
    !!meeting &&
    !['CANCELLED', 'COMPLETED'].includes(meeting.status) &&
    !!(meeting.googleMeetUrl || meeting.status === 'SCHEDULED')
  );
}

export function ensureOpenForAction(data: any, action: string) {
  if (recruitmentClosed(data))
    throw new ConflictException(
      'Hồ sơ đã kết thúc tuyển dụng. Không gửi thêm thư.',
    );
  const meeting = data?.interviewSchedule;
  if (
    hasMeeting(data) &&
    (action === 'INTERVIEW' ||
      !(Date.parse(meeting.time) + 3600000 <= Date.now()))
  )
    throw new ConflictException(
      'Hồ sơ đang có lịch phỏng vấn. Hãy kiểm tra lịch trước khi tiếp tục.',
    );
}

type LatestTest = {
  id: string;
  status: string;
  decision: string | null;
  closesAt: Date;
};
/**
 * A mail about the outcome must fit the newest test. reviewed is the result
 * that HR had on screen; the buttons in the candidate's file do not send one.
 */
export function ensureTestAllows(
  action: string,
  latest: LatestTest | undefined,
  awaitingTest: boolean,
  reviewed?: { id: string; decision: string | null },
  now = new Date(),
) {
  if (!latest && !awaitingTest && !reviewed) return;
  const turnDown = action === 'TALENT_POOL';
  if (latest?.status !== 'SUBMITTED') {
    const neverTaken = latest
      ? latest.status === 'SCHEDULED' && latest.closesAt < now
      : awaitingTest;
    if (turnDown && neverTaken && !reviewed) return;
    throw new ConflictException(
      'Ứng viên chưa làm Bài thi. Chỉ gửi được thư từ chối khi ứng viên chưa được mời thi hoặc bài thi đã quá hạn.',
    );
  }
  const seen =
    latest.id === reviewed?.id && latest.decision === reviewed.decision;
  const notPassed = latest.decision === 'NOT_PASSED';
  if (turnDown ? notPassed && (seen || !reviewed) : seen && !notPassed) return;
  throw new ConflictException(
    'Hãy xem kết quả mới nhất trong mục Bài thi trước khi gửi thư.',
  );
}

export async function ensureNoPendingDelivery(
  tx: Prisma.TransactionClient,
  candidateId: string,
) {
  const pending = await tx.evaluationEvent.findFirst({
    where: {
      evaluation: { candidateId },
      type: 'DELIVERY_REQUESTED',
      OR: ['PENDING', 'PROCESSING', 'UNKNOWN'].map((status) => ({
        data: { path: ['status'], equals: status },
      })),
    },
    select: { id: true },
  });
  if (pending)
    throw new ConflictException(
      'Có yêu cầu gửi đang xử lý hoặc chưa xác nhận. Hãy đối chiếu lịch sử trước khi tiếp tục.',
    );
}

// Serialize reservations for the shared company calendar until the request is persisted.
export async function reserveSlot(
  tx: Prisma.TransactionClient,
  start: string,
  end: string,
) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(6040506)`;
  const clash = await tx.evaluationEvent.findFirst({
    where: {
      type: 'DELIVERY_REQUESTED',
      AND: [
        { data: { path: ['action'], equals: 'INTERVIEW' } },
        {
          OR: ['PENDING', 'PROCESSING', 'UNKNOWN', 'SENT'].map((status) => ({
            data: { path: ['status'], equals: status },
          })),
        },
        { data: { path: ['options', 'start'], lt: end } },
        { data: { path: ['options', 'end'], gt: start } },
      ],
    },
    select: { id: true },
  });
  if (clash)
    throw new ConflictException(
      'Khung giờ đã có lịch hoặc đang được giữ chỗ. Vui lòng chọn giờ khác.',
    );
}
