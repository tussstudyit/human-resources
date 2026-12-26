import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import axios from 'axios';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { signAction } from '../recruitment/action-links.js';
import {
  closedForTest,
  recruitmentClosed,
} from '../recruitment/candidate-stage.js';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const BATCH = 20;
export type NoticeKind =
  'SCHEDULED' | 'OPENED' | 'CLOSING' | 'REMINDER' | 'EXPIRED';
/** Tests close at midnight; nobody should read that at night. 8 to 21 h. */
export const isDaytime = (now: Date) => {
  const hour = (now.getUTCHours() + 7) % 24;
  return hour >= 8 && hour < 21;
};
/** HR can remind someone again after this long. */
const REMIND_AGAIN = 12 * 60 * MINUTE;

const withCandidate = {
  candidate: { include: { job: { select: { title: true } } } },
} satisfies Prisma.TestAttemptInclude;
type Attempt = Prisma.TestAttemptGetPayload<{ include: typeof withCandidate }>;

/**
 * The mails that make sense right now. forAt is the time a mail talks about, so
 * a new deadline gets a new reminder and an old one is never sent late.
 */
export function dueNotices(
  attempt: Pick<Attempt, 'status' | 'opensAt' | 'closesAt'> & {
    candidate: { parsedSkillsJson: Prisma.JsonValue };
  },
  now: Date,
): { kind: NoticeKind; forAt: Date }[] {
  const { opensAt, closesAt } = attempt;
  if (
    attempt.status !== 'SCHEDULED' ||
    now >= closesAt ||
    recruitmentClosed(attempt.candidate.parsedSkillsJson)
  )
    return [];
  if (now < opensAt) return [{ kind: 'SCHEDULED', forAt: opensAt }];
  const lastDay = new Date(closesAt.getTime() - DAY);
  // Open for less than a day: the opening mail already is the reminder.
  return opensAt < lastDay && now >= lastDay
    ? [{ kind: 'CLOSING', forAt: closesAt }]
    : [{ kind: 'OPENED', forAt: opensAt }];
}

/**
 * HR's own reminder has the same text, so it takes the place of ours, unless
 * the deadline it told was changed since.
 */
const remindedSince = (
  attempt: {
    notices: { kind: string; status: string; createdAt: Date }[];
    changes: { createdAt: Date }[];
  },
  kind: string,
  forAt: Date,
) => {
  const from = kind === 'CLOSING' ? forAt.getTime() - DAY : forAt.getTime();
  return (
    kind !== 'SCHEDULED' &&
    attempt.notices.some(
      (n) =>
        n.kind === 'REMINDER' &&
        !['CANCELLED', 'FAILED'].includes(n.status) &&
        n.createdAt.getTime() >= from &&
        !attempt.changes.some((c) => c.createdAt > n.createdAt),
    )
  );
};
const withNotices = {
  notices: true,
  changes: { where: { action: 'EXTEND' }, select: { createdAt: true } },
} satisfies Prisma.TestAttemptInclude;

const canRemind = (attempt: Attempt, now: Date) =>
  now >= attempt.opensAt &&
  dueNotices(attempt, now).some((d) => d.kind !== 'SCHEDULED');

/** Asks n8n to mail candidates about their test, and keeps what became of it. */
@Injectable()
export class NoticeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('TestNotices');
  private timer?: NodeJS.Timeout;
  private busy = false;
  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.sweep().catch(() => this.logger.error('Could not send test mails'));
    }, MINUTE);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async sweep(now = new Date()) {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.settle(now);
      const attempts = await this.prisma.testAttempt.findMany({
        where: { status: 'SCHEDULED', closesAt: { gt: now } },
        include: { ...withCandidate, ...withNotices },
        orderBy: { createdAt: 'asc' },
      });
      let sent = 0;
      if (isDaytime(now))
        for (const { id, tries } of await this.prisma.testNotice.findMany({
          where: { kind: 'EXPIRED', status: 'WAITING', nextAt: { lte: now } },
          orderBy: { createdAt: 'asc' },
          take: BATCH,
        }))
          if (await this.request(id, tries, now)) sent++;
      for (const attempt of attempts)
        for (const { kind, forAt } of [
          ...dueNotices(attempt, now),
          ...attempt.notices.filter(
            (n) => n.kind === 'REMINDER' && n.status === 'WAITING',
          ),
        ]) {
          const old = attempt.notices.find(
            (n) => n.kind === kind && n.forAt.getTime() === forAt.getTime(),
          );
          if (old && (old.status !== 'WAITING' || old.nextAt > now)) continue;
          if (kind !== 'REMINDER' && remindedSince(attempt, kind, forAt))
            continue;
          if (sent >= BATCH) return;
          const notice = old ?? (await this.add(attempt.id, kind, forAt));
          if (!notice) continue;
          if (await this.request(notice.id, notice.tries, now)) sent++;
        }
    } finally {
      this.busy = false;
    }
  }

  /** Takes turns with remind(), so that only one of the two mails is made. */
  private add(attemptId: string, kind: string, forAt: Date) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM test_attempts WHERE id=${attemptId} FOR UPDATE`;
      const attempt = await tx.testAttempt.findUnique({
        where: { id: attemptId },
        select: withNotices,
      });
      if (!attempt || remindedSince(attempt, kind, forAt)) return null;
      return tx.testNotice.upsert({
        where: { attemptId_kind_forAt: { attemptId, kind, forAt } },
        create: { attemptId, kind, forAt },
        update: {},
      });
    });
  }

  /** Mails nobody answered for. One that may have gone out is never repeated. */
  private async settle(now: Date) {
    await this.prisma.testNotice.updateMany({
      where: {
        status: 'PROCESSING',
        updatedAt: { lt: new Date(now.getTime() - 30 * MINUTE) },
      },
      data: { status: 'UNKNOWN', detail: 'NO_RESULT' },
    });
    // Never claimed, so nothing was sent.
    await this.prisma.testNotice.updateMany({
      where: {
        status: 'REQUESTED',
        updatedAt: { lt: new Date(now.getTime() - 5 * MINUTE) },
      },
      data: { status: 'WAITING', detail: 'WEBHOOK_UNREACHABLE', token: null },
    });
    const waiting = await this.prisma.testNotice.findMany({
      where: { status: 'WAITING' },
      include: { attempt: { include: withCandidate } },
    });
    const late = waiting
      .filter((n) => !this.stillDue(n, now))
      .map(({ id }) => id);
    if (late.length)
      await this.prisma.testNotice.updateMany({
        where: { id: { in: late }, status: 'WAITING' },
        data: { status: 'CANCELLED' },
      });
  }
  private stillDue(
    notice: { kind: string; forAt: Date; attempt: Attempt },
    now: Date,
  ) {
    if (notice.kind === 'REMINDER') return canRemind(notice.attempt, now);
    if (notice.kind === 'EXPIRED')
      return closedForTest(
        notice.attempt.candidate.parsedSkillsJson,
        notice.attempt.id,
      );
    return dueNotices(notice.attempt, now).some(
      (d) =>
        d.kind === notice.kind && d.forAt.getTime() === notice.forAt.getTime(),
    );
  }

  /** True when a request went out. */
  private async request(id: string, tries: number, now: Date) {
    const url = process.env.N8N_TEST_INVITATION_WEBHOOK;
    if (!url || !this.configured()) {
      await this.prisma.testNotice.updateMany({
        where: { id, status: 'WAITING', detail: { not: 'NOT_CONFIGURED' } },
        data: { detail: 'NOT_CONFIGURED' },
      });
      return false;
    }
    const token = randomBytes(24).toString('base64url');
    const { count } = await this.prisma.testNotice.updateMany({
      where: { id, status: 'WAITING' },
      data: {
        status: 'REQUESTED',
        detail: '',
        token,
        tries: { increment: 1 },
      },
    });
    if (!count) return false;
    try {
      await axios.post(
        url,
        { noticeId: id, token },
        {
          timeout: 10_000,
          headers: { 'x-api-key': process.env.N8N_API_KEY! },
        },
      );
    } catch {
      // Only while unclaimed. After a claim, the workflow reports the result.
      await this.prisma.testNotice.updateMany({
        where: { id, token, status: 'REQUESTED' },
        data: {
          status: 'WAITING',
          detail: 'WEBHOOK_UNREACHABLE',
          token: null,
          nextAt: new Date(
            now.getTime() + Math.min(60, 2 ** (tries + 1)) * MINUTE,
          ),
        },
      });
    }
    return true;
  }

  /** The workflow calls this before it sends: exactly one caller gets the mail. */
  async claim(id: string, token: string) {
    const notice = await this.prisma.testNotice.findUnique({
      where: { id },
      include: { attempt: { include: withCandidate } },
    });
    if (!notice) throw new NotFoundException('Notice not found');
    const mine = { id, token, status: 'REQUESTED' };
    if (!this.stillDue(notice, new Date())) {
      await this.prisma.testNotice.updateMany({
        where: mine,
        data: { status: 'CANCELLED' },
      });
      return { claimed: false };
    }
    const { count } = await this.prisma.testNotice.updateMany({
      where: mine,
      data: { status: 'PROCESSING' },
    });
    if (!count) return { claimed: false };
    const { attempt } = notice;
    const { changes, notices } = await this.prisma.testAttempt.findUniqueOrThrow(
      {
        where: { id: attempt.id },
        select: {
          changes: { select: { action: true } },
          notices: { select: { id: true, status: true } },
        },
      },
    );
    const did = (action: string) => changes.some((c) => c.action === action);
    const { candidate } = attempt;
    return {
      claimed: true,
      noticeId: id,
      token,
      // The workflow has a text for an open test and one for its last day.
      kind:
        notice.kind !== 'REMINDER'
          ? notice.kind
          : attempt.closesAt.getTime() - Date.now() < DAY
            ? 'CLOSING'
            : 'OPENED',
      /** Nothing was sent before, so this mail also says thanks for applying. */
      firstMail:
        did('AUTO_CLOSE_ON') &&
        !notices.some((n) => n.id !== id && n.status !== 'CANCELLED'),
      /** Says that the application is closed when the test is not taken. */
      autoClose:
        did('AUTO_CLOSE_ON') && !did('EXTEND') && !attempt.supportAt,
      candidateName: candidate.name,
      candidateEmail: candidate.email,
      jobTitle: candidate.job.title,
      opensAt: attempt.opensAt,
      closesAt: attempt.closesAt,
      durationMinutes: attempt.durationMinutes,
      questionCount: attempt.questionCount,
      cameraRequired: attempt.cameraRequired,
      trackingUrl:
        process.env.FRONTEND_URL!.replace(/\/$/, '') +
        `/theo-doi-ho-so#${candidate.id}/` +
        signAction(
          candidate.id,
          candidate.latestEvaluationId ?? attempt.id,
          'track',
        ),
    };
  }

  async result(id: string, token: string, status: string) {
    const { count } = await this.prisma.testNotice.updateMany({
      where: { id, token, status: { in: ['PROCESSING', 'UNKNOWN'] } },
      data: {
        status,
        detail: status === 'SENT' ? '' : 'MAIL_NOT_CONFIRMED',
        ...(status === 'SENT' && { sentAt: new Date() }),
      },
    });
    if (count) return { recorded: true };
    const old = await this.prisma.testNotice.findUnique({ where: { id } });
    if (!old) throw new NotFoundException('Notice not found');
    // The workflow repeats its report when the answer got lost.
    if (old.token === token && old.status === status)
      return { recorded: true, duplicate: true };
    throw new ConflictException('This request was replaced or finished');
  }

  /** Queues one more mail for a test that is open and not started. */
  async remind(attemptId: string, now = new Date()) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM test_attempts WHERE id=${attemptId} FOR UPDATE`;
      const attempt = await tx.testAttempt.findUnique({
        where: { id: attemptId },
        include: { ...withCandidate, notices: true },
      });
      if (!attempt) throw new NotFoundException('Không tìm thấy bài thi.');
      if (!canRemind(attempt, now))
        throw new ConflictException(
          'Chỉ nhắc được khi bài thi đang mở và ứng viên chưa vào thi.',
        );
      if (
        attempt.notices.some(
          (n) =>
            n.kind !== 'REMINDER' &&
            this.stillDue({ ...n, attempt }, now) &&
            ['WAITING', 'REQUESTED', 'PROCESSING'].includes(n.status),
        )
      )
        throw new ConflictException(
          'Thư báo bài thi đang được gửi. Hãy thử lại sau ít phút.',
        );
      if (
        attempt.notices.some(
          (n) =>
            n.kind === 'REMINDER' &&
            n.status !== 'CANCELLED' &&
            now.getTime() - n.createdAt.getTime() < REMIND_AGAIN,
        )
      )
        throw new ConflictException(
          'Đã nhắc trong 12 giờ qua. Hãy chờ thêm để không làm phiền ứng viên.',
        );
      const { status, detail } = await tx.testNotice.create({
        data: { attemptId, kind: 'REMINDER', forAt: now },
      });
      return {
        queued: true,
        status,
        detail: this.configured() ? detail : 'NOT_CONFIGURED',
      };
    });
  }
  private configured() {
    return !!(
      process.env.N8N_TEST_INVITATION_WEBHOOK &&
      process.env.FRONTEND_URL &&
      process.env.N8N_API_KEY
    );
  }

  /** HR decides, because an unconfirmed mail may already have arrived. */
  async resend(id: string) {
    const { count } = await this.prisma.testNotice.updateMany({
      where: { id, status: { in: ['FAILED', 'UNKNOWN'] } },
      data: {
        status: 'WAITING',
        detail: '',
        token: null,
        tries: 0,
        nextAt: new Date(),
      },
    });
    if (!count) throw new ConflictException('Thư này không cần gửi lại.');
    return { queued: true };
  }
}
