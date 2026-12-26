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
import type { AttemptChangeDto, EventDto } from './dto/assessment.dto.js';
import {
  assess,
  INSTANT_EVENTS,
  isSmallJpeg,
  MAX_EVENTS,
  MAX_PHOTOS,
  SILENCE_MS,
} from './monitoring.js';
import type { BlueprintRow } from './blueprint.js';
import {
  drawByBlueprint,
  drawPaper,
  scoreBySkill,
  scoreOf,
  testWindow,
  type PaperQuestion,
} from './paper.js';
import { skillKey } from './skills.js';
import {
  closedForTest,
  recruitmentClosed,
  TEST_NOT_TAKEN,
} from '../recruitment/candidate-stage.js';
import { ensureNoPendingDelivery } from '../recruitment/delivery-policy.js';
import { photoFile, removePhotos, savePhoto } from './photo-files.js';

type Tx = Prisma.TransactionClient;
const hash = (key: string) => createHash('sha256').update(key).digest('hex');
const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
/** Who made a change that no person made. */
export const SYSTEM = 'SYSTEM';
/** Photos are kept this long after a test, then deleted. */
export const PHOTO_DAYS = 30;

@Injectable()
export class AttemptService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('TestAttempts');
  private timer?: NodeJS.Timeout;
  private cleaner?: NodeJS.Timeout;
  private closer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    // Submits tests whose time ran out even if the browser is long gone.
    this.timer = setInterval(() => {
      this.inviteScored().catch(() =>
        this.logger.error('Could not invite candidates to their test'),
      );
      this.submitExpired().catch(() =>
        this.logger.error('Could not submit expired tests'),
      );
    }, 15_000);
    this.timer.unref();
    this.closer = setInterval(() => {
      this.closeUntaken().catch(() =>
        this.logger.error('Could not close tests that were not taken'),
      );
    }, MINUTE);
    this.closer.unref();
    const clean = () =>
      this.removeOldPhotos().catch(() =>
        this.logger.error('Could not remove old test photos'),
      );
    this.cleaner = setInterval(clean, 60 * MINUTE);
    this.cleaner.unref();
    void clean();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
    clearInterval(this.cleaner);
    clearInterval(this.closer);
  }

  async removeOldPhotos(now = new Date()) {
    const old = await this.prisma.testAttempt.findMany({
      where: {
        status: 'SUBMITTED',
        submittedAt: {
          lt: new Date(now.getTime() - PHOTO_DAYS * 1440 * MINUTE),
        },
        photos: { some: {} },
      },
      select: { id: true },
      take: 200,
    });
    for (const { id } of old)
      try {
        // Files first: if this stops halfway, the next run finds the rows again.
        await removePhotos(id);
        await this.prisma.$transaction([
          this.prisma.testPhoto.deleteMany({ where: { attemptId: id } }),
          this.prisma.testAttempt.update({
            where: { id },
            data: { photosRemovedAt: now },
          }),
        ]);
      } catch {
        this.logger.error('Test photo cleanup pending: ' + id);
      }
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

  /**
   * Invites everyone whose CV scoring has ended, well or badly. The score does
   * not matter here: it only ranks. Repeating this is safe.
   */
  async inviteScored(now = new Date()) {
    const waiting = await this.prisma.candidate.findMany({
      where: {
        awaitingTest: true,
        OR: [
          { aiStatus: { not: 'PENDING' } },
          // Scoring gives up after 15 minutes; do not wait for it forever.
          { createdAt: { lt: new Date(now.getTime() - 30 * MINUTE) } },
        ],
      },
      select: { id: true },
      take: 200,
    });
    for (const { id } of waiting)
      try {
        await this.prisma.$transaction((tx) => this.inviteOne(tx, id, now));
      } catch {
        this.logger.error(`Could not schedule a test for ${id}`);
      }
  }
  private async inviteOne(tx: Tx, candidateId: string, now: Date) {
    const { count } = await tx.candidate.updateMany({
      where: { id: candidateId, awaitingTest: true },
      data: { awaitingTest: false },
    });
    if (!count) return false;
    const candidate = await tx.candidate.findUniqueOrThrow({
      where: { id: candidateId },
      include: {
        job: { include: { test: true } },
        testAttempts: { select: { id: true }, take: 1 },
      },
    });
    const { test } = candidate.job;
    // HR may have switched the test off, invited, or decided meanwhile.
    if (
      !test?.enabled ||
      candidate.testAttempts.length ||
      recruitmentClosed(candidate.parsedSkillsJson)
    )
      return false;
    await tx.testAttempt.create({
      data: {
        candidateId,
        number: 1,
        ...testWindow(now, test.openAfterDays, test.closeAfterDays),
        durationMinutes: test.durationMinutes,
        questionCount: test.questionCount,
        skills: test.skills as Prisma.InputJsonValue,
        blueprint: test.blueprint ?? undefined,
        passPercent: test.passPercent,
        // Only who was told so in the mail is turned down later.
        changes: {
          create: {
            action: 'AUTO_CLOSE_ON',
            reason: 'Quá hạn mà chưa vào thi thì hồ sơ tự đóng',
            actorId: SYSTEM,
          },
        },
      },
    });
    return true;
  }

  /**
   * Turns down who was invited automatically and let the time pass. Everything
   * that is not clear-cut stays for HR. Repeating this is safe.
   */
  async closeUntaken(now = new Date()) {
    const late = await this.prisma.testAttempt.findMany({
      where: {
        status: 'SCHEDULED',
        closesAt: { lt: now, gt: new Date(now.getTime() - 30 * DAY) },
        supportAt: null,
        changes: { some: { action: 'AUTO_CLOSE_ON' } },
        notices: { some: { status: 'SENT' } },
        NOT: { changes: { some: { action: 'AUTO_CLOSED' } } },
      },
      select: { id: true, candidateId: true },
      orderBy: { closesAt: 'asc' },
    });
    for (const { id, candidateId } of late)
      try {
        await this.prisma.$transaction((tx) =>
          this.closeOne(tx, id, candidateId, now),
        );
      } catch {
        this.logger.error(`Could not close the untaken test ${id}`);
      }
  }
  private async closeOne(tx: Tx, id: string, candidateId: string, now: Date) {
    // The candidate first, then the test, as start() does.
    await tx.$queryRaw`SELECT id FROM candidates WHERE id=${candidateId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM test_attempts WHERE id=${id} FOR UPDATE`;
    const { candidate, changes, notices, ...attempt } =
      await tx.testAttempt.findUniqueOrThrow({
        where: { id },
        include: {
          changes: { select: { action: true } },
          notices: { select: { status: true, sentAt: true } },
          candidate: { select: { parsedSkillsJson: true } },
        },
      });
    const data = candidate.parsedSkillsJson as any;
    const did = (...actions: string[]) =>
      changes.some((c) => actions.includes(c.action));
    if (
      attempt.status !== 'SCHEDULED' ||
      attempt.closesAt >= now ||
      attempt.supportAt ||
      !did('AUTO_CLOSE_ON') ||
      did('EXTEND', 'AUTO_CLOSED', 'PAPER_NOT_READY') ||
      // Told at least a day before the end, not in the last minute.
      !notices.some(
        (n) =>
          n.status === 'SENT' &&
          n.sentAt &&
          n.sentAt.getTime() <= attempt.closesAt.getTime() - DAY,
      ) ||
      recruitmentClosed(data) ||
      data?.interviewSchedule ||
      (await tx.testAttempt.count({
        where: { candidateId, number: { gt: attempt.number } },
      })) ||
      (await this.deliveryPending(tx, candidateId)) ||
      !(await this.draw(tx, attempt))
    )
      return false;
    await tx.candidate.update({
      where: { id: candidateId },
      data: {
        parsedSkillsJson: {
          // Very old rows hold only a list of skills.
          ...(Array.isArray(data) ? { skills: data } : data),
          rejection: {
            status: 'REJECTED',
            rejectedAt: now.toISOString(),
            emailSent: false,
            scenario: TEST_NOT_TAKEN,
            attemptId: id,
          },
        },
      },
    });
    await tx.testAttemptChange.create({
      data: {
        attemptId: id,
        action: 'AUTO_CLOSED',
        reason: 'Không vào thi trước khi bài thi đóng',
        actorId: SYSTEM,
      },
    });
    // The one mail about it. NoticeService sends it in the morning.
    await tx.testNotice.create({
      data: { attemptId: id, kind: 'EXPIRED', forAt: attempt.closesAt },
    });
    return true;
  }
  private deliveryPending(tx: Tx, candidateId: string) {
    return ensureNoPendingDelivery(tx, candidateId).then(
      () => false,
      (error) => {
        if (error instanceof ConflictException) return true;
        throw error;
      },
    );
  }
  /** Null when the approved questions do not fill this test. */
  private async draw(tx: Tx, attempt: TestAttempt) {
    const wanted = new Set((attempt.skills as string[]).map(skillKey));
    const names = await tx.testQuestion.findMany({
      where: { status: 'APPROVED' },
      distinct: ['skill'],
      select: { skill: true },
    });
    const bank = await tx.testQuestion.findMany({
      where: {
        status: 'APPROVED',
        skill: {
          in: names
            .map((n) => n.skill)
            .filter((name) => wanted.has(skillKey(name))),
        },
      },
    });
    return attempt.blueprint
      ? drawByBlueprint(bank, attempt.blueprint as BlueprintRow[])
      : drawPaper(bank, attempt.questionCount);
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
    const result = await this.prisma.$transaction(async (tx) => {
      const turnedDown = await this.ensureNotTurnedDown(tx, candidateId).then(
        () => false,
        () => true,
      );
      let attempt = await this.locked(tx, id);
      const now = new Date();
      if (attempt.status === 'SUBMITTED') return null;
      if (attempt.status === 'SCHEDULED') {
        if (now < attempt.opensAt)
          throw new ForbiddenException('Chưa tới giờ mở bài thi.');
        if (now >= attempt.closesAt || turnedDown)
          throw new ForbiddenException(
            'Bài thi đã đóng. Hãy liên hệ bộ phận tuyển dụng nếu bạn cần hỗ trợ.',
          );
        const paper = await this.draw(tx, attempt);
        if (!paper) {
          this.logger.error(`Not enough approved questions for test ${id}`);
          // Our fault, so this person is never turned down for being late.
          if (
            !(await tx.testAttemptChange.count({
              where: { attemptId: id, action: 'PAPER_NOT_READY' },
            }))
          )
            await tx.testAttemptChange.create({
              data: {
                attemptId: id,
                action: 'PAPER_NOT_READY',
                reason: 'Ứng viên vào thi khi đề chưa đủ câu đã duyệt',
                actorId: SYSTEM,
              },
            });
          return 'NOT_READY';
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
      await this.noteSilence(tx, attempt, now);
      // Whatever the last window left open, such as being closed, ends here.
      for (const { id: event, at } of await tx.testEvent.findMany({
        where: {
          attemptId: id,
          durationMs: null,
          type: { notIn: [...INSTANT_EVENTS] },
        },
      }))
        await tx.testEvent.update({
          where: { id: event },
          data: { durationMs: now.getTime() - at.getTime() },
        });
      await tx.testAttempt.update({
        where: { id },
        data: {
          sessionHash: hash(key),
          sessions: { increment: 1 },
          consentAt: attempt.consentAt ?? now,
          lastSeenAt: now,
        },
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
    // Let locked() commit an automatic submission before reporting a conflict.
    if (!result) throw new ConflictException('Bài thi này đã nộp.');
    if (result === 'NOT_READY')
      throw new ConflictException(
        'Đề thi chưa sẵn sàng. Lượt thi của bạn vẫn được giữ, hãy thử lại sau hoặc liên hệ bộ phận tuyển dụng.',
      );
    return result;
  }

  async answer(
    candidateId: string,
    session: string,
    position: number,
    choice: number | null,
    ago = 0,
  ) {
    return this.inSession(candidateId, session, async (tx, attempt) => {
      const question = (attempt.paper as PaperQuestion[])[position];
      if (!question || (choice !== null && choice >= question.options.length))
        throw new BadRequestException('Lựa chọn không hợp lệ.');
      await tx.testAnswer.upsert({
        where: { attemptId_position: { attemptId: attempt.id, position } },
        // ago: how long the choice waited for the network before it arrived.
        create: {
          attemptId: attempt.id,
          position,
          choice,
          firstAt: this.happened(attempt, ago),
        },
        update: { choice },
      });
      return { saved: true, remainingMs: this.remaining(attempt) };
    });
  }

  /** Doubles as the heartbeat, so it is sent even when nothing happened. */
  async report(candidateId: string, session: string, events: EventDto[]) {
    return this.inSession(candidateId, session, async (tx, attempt) => {
      await this.noteSilence(tx, attempt, new Date());
      const known = new Map(
        (await tx.testEvent.findMany({ where: { attemptId: attempt.id } })).map(
          (e) => [e.clientId, e],
        ),
      );
      for (const event of events) {
        const durationMs = event.duration ?? null;
        const old = known.get(event.id);
        if (old) {
          // The same event again, now finished or longer. It never gets shorter.
          if (durationMs !== null && durationMs > (old.durationMs ?? -1))
            await tx.testEvent.update({
              where: { id: old.id },
              data: { durationMs },
            });
          continue;
        }
        if (known.size >= MAX_EVENTS) continue;
        known.set(
          event.id,
          await tx.testEvent.create({
            data: {
              attemptId: attempt.id,
              clientId: event.id,
              type: event.type,
              at: this.happened(attempt, event.ago),
              durationMs,
            },
          }),
        );
      }
      await tx.testAttempt.update({
        where: { id: attempt.id },
        data: { lastSeenAt: new Date() },
      });
      return { remainingMs: this.remaining(attempt) };
    });
  }

  async addPhoto(
    candidateId: string,
    session: string,
    file: Buffer,
    reason: string,
    ago: number,
  ) {
    if (!isSmallJpeg(file))
      throw new BadRequestException('Cần ảnh JPEG nhỏ từ camera.');
    return this.inSession(candidateId, session, async (tx, attempt) => {
      const count = await tx.testPhoto.count({
        where: { attemptId: attempt.id },
      });
      if (count >= MAX_PHOTOS) return { saved: false };
      const photo = await tx.testPhoto.create({
        data: {
          attemptId: attempt.id,
          reason,
          at: this.happened(attempt, ago),
          bytes: file.length,
        },
      });
      // Last, so a full disk undoes the row as well.
      await savePhoto(attempt.id, photo.id, file);
      return { saved: true };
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
    const result = await this.prisma.$transaction(async (tx) => {
      const attempt = await this.locked(tx, id);
      if (attempt.status === 'SUBMITTED') return null;
      await tx.testAttempt.update({
        where: { id },
        data: { supportNote: note, supportAt: new Date() },
      });
      return { requested: true };
    });
    // Let locked() commit an automatic submission before reporting a conflict.
    if (!result) throw new ConflictException('Bài thi này đã nộp.');
    return result;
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
        events: { orderBy: { at: 'asc' }, omit: { clientId: true } },
        photos: { orderBy: { at: 'asc' } },
        notices: {
          orderBy: { createdAt: 'asc' },
          omit: { token: true },
        },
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
        skillScores:
          attempt.status === 'SUBMITTED' && attempt.paper
            ? scoreBySkill(attempt.paper as PaperQuestion[], attempt.answers)
            : null,
        missed: attempt.status === 'SCHEDULED' && attempt.closesAt < new Date(),
        monitoring: attempt.startedAt
          ? assess(
              attempt,
              attempt.events,
              attempt.answers,
              // Removed on purpose is not the same as never received.
              attempt.photosRemovedAt ? 1 : attempt.photos.length,
            )
          : null,
        changes: changes.map(({ actorId, ...change }) => ({
          ...change,
          actor:
            actorId === SYSTEM
              ? 'Hệ thống'
              : (names.get(actorId) ?? 'Tài khoản đã xóa'),
        })),
      })),
    };
  }

  async photo(attemptId: string, photoId: string) {
    const photo = await this.prisma.testPhoto.findFirst({
      where: { id: photoId, attemptId },
    });
    if (!photo) throw new NotFoundException('Không tìm thấy ảnh.');
    return photoFile(attemptId, photoId);
  }

  /** A first test for someone who applied earlier, or another try. */
  async invite(candidateId: string, reason: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.ensureNotTurnedDown(tx, candidateId);
      const candidate = await tx.candidate.findUniqueOrThrow({
        where: { id: candidateId },
        select: { job: { select: { test: true } } },
      });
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
      await tx.candidate.update({
        where: { id: candidateId },
        data: { awaitingTest: false },
      });
      const attempt = await tx.testAttempt.create({
        data: {
          candidateId,
          number: (last?.number ?? 0) + 1,
          opensAt: now,
          closesAt: testWindow(now, 0, test.closeAfterDays).closesAt,
          durationMinutes: test.durationMinutes,
          questionCount: test.questionCount,
          skills: test.skills as Prisma.InputJsonValue,
          blueprint: test.blueprint ?? undefined,
          passPercent: test.passPercent,
          changes: {
            create: { action: last ? 'RETAKE' : 'INVITE', reason, actorId },
          },
        },
      });
      return { id: attempt.id };
    });
  }

  async change(id: string, dto: AttemptChangeDto, actorId: string) {
    const found = await this.prisma.testAttempt.findUnique({
      where: { id },
      select: { candidateId: true },
    });
    if (!found) throw new NotFoundException('Không tìm thấy bài thi.');
    const result = await this.prisma.$transaction(async (tx) => {
      // More time takes back what the system did, never a decision of HR. An
      // error below undoes this as well.
      if (dto.action === 'EXTEND') await this.reopen(tx, found.candidateId, id);
      await this.ensureNotTurnedDown(tx, found.candidateId);
      const attempt = await this.locked(tx, id);
      if (attempt.status === 'SUBMITTED') return null;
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
    // Let locked() commit an automatic submission before reporting a conflict.
    if (!result)
      throw new ConflictException(
        'Bài thi đã nộp. Hãy tạo lượt thi lại nếu cần.',
      );
    return result;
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
  private async reopen(tx: Tx, candidateId: string, attemptId: string) {
    await tx.$queryRaw`SELECT id FROM candidates WHERE id=${candidateId} FOR UPDATE`;
    const { parsedSkillsJson } = await tx.candidate.findUniqueOrThrow({
      where: { id: candidateId },
      select: { parsedSkillsJson: true },
    });
    if (!closedForTest(parsedSkillsJson, attemptId)) return;
    const { rejection: _, ...rest } = parsedSkillsJson as Prisma.JsonObject;
    await tx.candidate.update({
      where: { id: candidateId },
      data: { parsedSkillsJson: rest as Prisma.InputJsonObject },
    });
    await tx.testNotice.updateMany({
      where: {
        attemptId,
        kind: 'EXPIRED',
        status: { in: ['WAITING', 'REQUESTED', 'FAILED'] },
      },
      data: { status: 'CANCELLED' },
    });
  }
  /**
   * No new chance once the outcome is decided or its mail is on the way. Locks
   * the candidate, always before the test, as sending that mail does.
   */
  private async ensureNotTurnedDown(tx: Tx, candidateId: string) {
    await tx.$queryRaw`SELECT id FROM candidates WHERE id=${candidateId} FOR UPDATE`;
    const candidate = await tx.candidate.findUnique({
      where: { id: candidateId },
      select: { parsedSkillsJson: true },
    });
    if (!candidate) throw new NotFoundException('Không tìm thấy hồ sơ.');
    if (recruitmentClosed(candidate.parsedSkillsJson))
      throw new ConflictException(
        'Hồ sơ đã kết thúc tuyển dụng, không mở thêm bài thi.',
      );
    await ensureNoPendingDelivery(tx, candidateId);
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
    await this.noteSilence(tx, attempt, submittedAt);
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
  /** The browser cannot report its own silence, so the server does. */
  private async noteSilence(tx: Tx, attempt: TestAttempt, until: Date) {
    const last = attempt.lastSeenAt;
    if (!last || until.getTime() - last.getTime() < SILENCE_MS) return;
    await tx.testEvent.create({
      data: {
        attemptId: attempt.id,
        clientId: 'silence-' + last.getTime(),
        type: 'SIGNAL_LOST',
        at: last,
        durationMs: until.getTime() - last.getTime(),
      },
    });
  }
  /** The browser says how long ago, so its clock does not matter. */
  private happened(attempt: TestAttempt, ago: number) {
    const start = attempt.startedAt!.getTime();
    return new Date(Math.max(start, Date.now() - ago));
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
