import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, type TestAttempt } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AttemptChangeDto } from './dto/assessment.dto.js';
import { drawPaper, scoreOf, testWindow, type PaperQuestion } from './paper.js';

type Tx = Prisma.TransactionClient;
const hash = (key: string) => createHash('sha256').update(key).digest('hex');
const MINUTE = 60_000;

@Injectable()
export class AttemptService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('TestAttempts');
  private timer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    // Submits tests whose time ran out even if the browser is long gone.
    this.timer = setInterval(() => {
      this.submitExpired().catch(() =>
        this.logger.error('Could not submit expired tests'),
      );
    }, 15_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async submitExpired() {
    const late = await this.prisma.testAttempt.findMany({
      where: { status: 'IN_PROGRESS', expiresAt: { lte: new Date() } },
      select: { id: true },
      take: 200,
    });
    // One broken row must not hold back the others.
    const results = await Promise.allSettled(
      late.map(({ id }) =>
        this.prisma.$transaction((tx) => this.locked(tx, id)),
      ),
    );
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed) this.logger.error(`${failed} expired tests were not submitted`);
  }

  /** Called after an application is saved. No test, or a test that is off: nothing. */
  async schedule(candidateId: string, jobId: string, applied: Date) {
    const test = await this.prisma.jobTest.findUnique({ where: { jobId } });
    if (!test?.enabled) return null;
    return this.prisma.testAttempt.create({
      data: {
        candidateId,
        number: 1,
        ...testWindow(applied, test.openAfterDays, test.closeAfterDays),
        durationMinutes: test.durationMinutes,
        questionCount: test.questionCount,
        skills: test.skills as Prisma.InputJsonValue,
      },
    });
  }

  // ---------------------------------------------------------------- candidate

  async forCandidate(candidateId: string) {
    const id = await this.currentId(candidateId);
    if (!id) return { test: null };
    const attempt = await this.prisma.$transaction((tx) => this.locked(tx, id));
    return { test: this.publicView(attempt) };
  }

  /** Starts the clock once. Calling it again continues in this browser instead. */
  async start(candidateId: string) {
    const id = await this.requireId(candidateId);
    const key = randomBytes(24).toString('base64url');
    return this.prisma.$transaction(async (tx) => {
      let attempt = await this.locked(tx, id);
      const now = new Date();
      if (attempt.status === 'SUBMITTED')
        throw new ConflictException('Bài thi này đã nộp.');
      if (attempt.status === 'SCHEDULED') {
        if (now < attempt.opensAt)
          throw new ForbiddenException('Chưa tới giờ mở bài thi.');
        if (now > attempt.closesAt)
          throw new ForbiddenException(
            'Bài thi đã đóng. Hãy liên hệ bộ phận tuyển dụng nếu bạn cần hỗ trợ.',
          );
        const paper = drawPaper(
          await tx.testQuestion.findMany({
            where: {
              status: 'APPROVED',
              skill: { in: attempt.skills as string[] },
            },
          }),
          attempt.questionCount,
        );
        if (!paper) {
          this.logger.error(`Not enough approved questions for test ${id}`);
          throw new ConflictException(
            'Đề thi chưa sẵn sàng. Lượt thi của bạn vẫn được giữ, hãy thử lại sau hoặc liên hệ bộ phận tuyển dụng.',
          );
        }
        attempt = await tx.testAttempt.update({
          where: { id },
          data: {
            status: 'IN_PROGRESS',
            startedAt: now,
            expiresAt: new Date(
              now.getTime() + attempt.durationMinutes * MINUTE,
            ),
            paper,
          },
        });
      }
      await tx.testAttempt.update({
        where: { id },
        data: { sessionHash: hash(key), sessions: { increment: 1 } },
      });
      const answers = await tx.testAnswer.findMany({
        where: { attemptId: id },
        select: { position: true, choice: true },
      });
      return {
        session: key,
        test: this.publicView(attempt),
        questions: (attempt.paper as PaperQuestion[]).map((q, position) => ({
          position,
          text: q.text,
          options: q.options,
          choice: answers.find((a) => a.position === position)?.choice ?? null,
        })),
      };
    });
  }

  async answer(
    candidateId: string,
    session: string,
    position: number,
    choice: number | null,
  ) {
    return this.inSession(candidateId, session, async (tx, attempt) => {
      const question = (attempt.paper as PaperQuestion[])[position];
      if (!question || (choice !== null && choice >= question.options.length))
        throw new BadRequestException('Lựa chọn không hợp lệ.');
      await tx.testAnswer.upsert({
        where: { attemptId_position: { attemptId: attempt.id, position } },
        create: { attemptId: attempt.id, position, choice },
        update: { choice },
      });
      return { saved: true, remainingMs: this.remaining(attempt) };
    });
  }

  async submit(candidateId: string, session: string) {
    const id = await this.requireId(candidateId);
    return this.prisma.$transaction(async (tx) => {
      const attempt = await this.locked(tx, id);
      // A repeated click, or a click just as the time ran out, is fine.
      if (attempt.status !== 'SUBMITTED') {
        this.checkSession(attempt, session);
        await this.finish(tx, attempt, 'CANDIDATE', new Date());
      }
      return { submitted: true };
    });
  }

  async support(candidateId: string, note: string) {
    const id = await this.requireId(candidateId);
    return this.prisma.$transaction(async (tx) => {
      const attempt = await this.locked(tx, id);
      if (attempt.status === 'SUBMITTED')
        throw new ConflictException('Bài thi này đã nộp.');
      await tx.testAttempt.update({
        where: { id },
        data: { supportNote: note, supportAt: new Date() },
      });
      return { requested: true };
    });
  }

  // ----------------------------------------------------------------------- HR

  async list(candidateId: string) {
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      select: { job: { select: { test: true } } },
    });
    if (!candidate) throw new NotFoundException('Không tìm thấy hồ sơ.');
    const open = await this.currentId(candidateId);
    if (open) await this.prisma.$transaction((tx) => this.locked(tx, open));
    const attempts = await this.prisma.testAttempt.findMany({
      where: { candidateId },
      orderBy: { number: 'desc' },
      include: {
        answers: { orderBy: { position: 'asc' } },
        changes: { orderBy: { createdAt: 'desc' } },
      },
      omit: { sessionHash: true },
    });
    const names = new Map(
      (
        await this.prisma.user.findMany({
          where: {
            id: {
              in: attempts.flatMap((a) => a.changes.map((c) => c.actorId)),
            },
          },
          select: { id: true, fullName: true },
        })
      ).map((u) => [u.id, u.fullName]),
    );
    return {
      testEnabled: !!candidate.job.test?.enabled,
      attempts: attempts.map(({ changes, ...attempt }) => ({
        ...attempt,
        missed: attempt.status === 'SCHEDULED' && attempt.closesAt < new Date(),
        changes: changes.map(({ actorId, ...change }) => ({
          ...change,
          actor: names.get(actorId) ?? 'Tài khoản đã xóa',
        })),
      })),
    };
  }

  /** A first test for someone who applied earlier, or another try. */
  async invite(candidateId: string, reason: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM candidates WHERE id=${candidateId} FOR UPDATE`;
      const candidate = await tx.candidate.findUnique({
        where: { id: candidateId },
        select: { job: { select: { test: true } } },
      });
      if (!candidate) throw new NotFoundException('Không tìm thấy hồ sơ.');
      const test = candidate.job.test;
      if (!test?.enabled)
        throw new ConflictException('Vị trí này chưa bật bài thi.');
      const last = await tx.testAttempt.findFirst({
        where: { candidateId },
        orderBy: { number: 'desc' },
        select: { id: true, number: true },
      });
      if (last && (await this.locked(tx, last.id)).status !== 'SUBMITTED')
        throw new ConflictException(
          'Lượt thi hiện tại chưa nộp. Hãy gia hạn hoặc cộng giờ thay vì tạo lượt mới.',
        );
      const now = new Date();
      const attempt = await tx.testAttempt.create({
        data: {
          candidateId,
          number: (last?.number ?? 0) + 1,
          opensAt: now,
          closesAt: testWindow(now, 0, test.closeAfterDays).closesAt,
          durationMinutes: test.durationMinutes,
          questionCount: test.questionCount,
          skills: test.skills as Prisma.InputJsonValue,
          changes: {
            create: { action: last ? 'RETAKE' : 'INVITE', reason, actorId },
          },
        },
      });
      return { id: attempt.id };
    });
  }

  async change(id: string, dto: AttemptChangeDto, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const attempt = await this.locked(tx, id);
      if (attempt.status === 'SUBMITTED')
        throw new ConflictException(
          'Bài thi đã nộp. Hãy tạo lượt thi lại nếu cần.',
        );
      const now = new Date();
      const waiting = attempt.status === 'SCHEDULED';
      let data: Prisma.TestAttemptUpdateInput;
      let detail: Prisma.InputJsonValue = {};
      switch (dto.action) {
        case 'OPEN_NOW':
          if (!waiting) throw new ConflictException('Ứng viên đang làm bài.');
          if (attempt.opensAt <= now)
            throw new ConflictException('Bài thi đã mở rồi.');
          data = { opensAt: now };
          break;
        case 'EXTEND': {
          if (!waiting)
            throw new ConflictException(
              'Ứng viên đang làm bài. Hãy dùng "Cộng giờ".',
            );
          const closesAt = new Date(dto.closesAt ?? 0);
          if (closesAt <= now || closesAt <= attempt.closesAt)
            throw new BadRequestException(
              'Hạn mới phải sau hạn cũ và sau thời điểm hiện tại.',
            );
          data = { closesAt };
          detail = {
            from: attempt.closesAt.toISOString(),
            to: closesAt.toISOString(),
          };
          break;
        }
        case 'ADD_TIME':
          if (!dto.minutes)
            throw new BadRequestException('Cần số phút cộng thêm.');
          data = {
            durationMinutes: { increment: dto.minutes },
            ...(attempt.expiresAt && {
              expiresAt: new Date(
                attempt.expiresAt.getTime() + dto.minutes * MINUTE,
              ),
            }),
          };
          detail = { minutes: dto.minutes };
          break;
        case 'WAIVE_CAMERA':
          if (!attempt.cameraRequired)
            throw new ConflictException('Lượt thi này đã miễn camera.');
          data = { cameraRequired: false };
      }
      await tx.testAttempt.update({ where: { id }, data });
      await tx.testAttemptChange.create({
        data: {
          attemptId: id,
          action: dto.action,
          reason: dto.reason,
          detail,
          actorId,
        },
      });
      return { changed: true };
    });
  }

  // ------------------------------------------------------------------ helpers

  /** Runs for the one browser that holds the test, while there is time left. */
  protected async inSession<T>(
    candidateId: string,
    session: string,
    work: (tx: Tx, attempt: TestAttempt) => Promise<T>,
  ): Promise<T> {
    const id = await this.requireId(candidateId);
    const result = await this.prisma.$transaction(async (tx) => {
      const attempt = await this.locked(tx, id);
      // Returned, not thrown: an error would undo the automatic submission.
      if (attempt.status !== 'IN_PROGRESS') return null;
      this.checkSession(attempt, session);
      return { value: await work(tx, attempt) };
    });
    if (!result)
      throw new ConflictException({
        code: 'TEST_CLOSED',
        message: 'Bài thi đã kết thúc hoặc chưa bắt đầu.',
      });
    return result.value;
  }
  private checkSession(attempt: TestAttempt, session: string) {
    if (!session || hash(session) !== attempt.sessionHash)
      throw new ConflictException({
        code: 'OTHER_SESSION',
        message: 'Bài thi đang mở ở một cửa sổ khác.',
      });
  }
  /** Locks the attempt and submits it first if its time is already over. */
  private async locked(tx: Tx, id: string): Promise<TestAttempt> {
    await tx.$queryRaw`SELECT id FROM test_attempts WHERE id=${id} FOR UPDATE`;
    const attempt = await tx.testAttempt.findUnique({ where: { id } });
    if (!attempt) throw new NotFoundException('Không tìm thấy bài thi.');
    return attempt.status === 'IN_PROGRESS' && attempt.expiresAt! <= new Date()
      ? this.finish(tx, attempt, 'TIMEOUT', attempt.expiresAt!)
      : attempt;
  }
  private async finish(
    tx: Tx,
    attempt: TestAttempt,
    submitReason: 'CANDIDATE' | 'TIMEOUT',
    submittedAt: Date,
  ) {
    const answers = await tx.testAnswer.findMany({
      where: { attemptId: attempt.id },
    });
    return tx.testAttempt.update({
      where: { id: attempt.id },
      data: {
        status: 'SUBMITTED',
        submitReason,
        submittedAt,
        score: scoreOf(attempt.paper as PaperQuestion[], answers),
        sessionHash: null,
      },
    });
  }
  private async currentId(candidateId: string) {
    const attempt = await this.prisma.testAttempt.findFirst({
      where: { candidateId },
      orderBy: { number: 'desc' },
      select: { id: true },
    });
    return attempt?.id;
  }
  private async requireId(candidateId: string) {
    const id = await this.currentId(candidateId);
    if (!id) throw new NotFoundException('Bạn chưa có bài thi nào.');
    return id;
  }
  private remaining(attempt: TestAttempt) {
    return attempt.status === 'IN_PROGRESS'
      ? Math.max(0, attempt.expiresAt!.getTime() - Date.now())
      : null;
  }
  /** Everything a candidate may know. Never the key, the score or the session. */
  private publicView(attempt: TestAttempt) {
    const now = new Date();
    const state =
      attempt.status !== 'SCHEDULED'
        ? attempt.status
        : now < attempt.opensAt
          ? 'WAITING'
          : now > attempt.closesAt
            ? 'MISSED'
            : 'OPEN';
    return {
      state: state as
        'WAITING' | 'OPEN' | 'MISSED' | 'IN_PROGRESS' | 'SUBMITTED',
      opensAt: attempt.opensAt,
      closesAt: attempt.closesAt,
      opensInMs: Math.max(0, attempt.opensAt.getTime() - now.getTime()),
      durationMinutes: attempt.durationMinutes,
      questionCount: attempt.questionCount,
      cameraRequired: attempt.cameraRequired,
      supportRequested: !!attempt.supportAt,
      submittedAt: attempt.submittedAt,
      timedOut: attempt.submitReason === 'TIMEOUT',
      remainingMs: this.remaining(attempt),
    };
  }
}
