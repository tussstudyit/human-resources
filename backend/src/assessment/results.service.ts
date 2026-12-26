import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { candidateStage, closedForTest } from '../recruitment/candidate-stage.js';
import { EvaluationService } from '../recruitment/evaluation.service.js';
import type { DecisionDto, InterviewDto } from './dto/assessment.dto.js';
import { assess } from './monitoring.js';
import { scoreBySkill, type PaperQuestion } from './paper.js';
import { QuestionBankService } from './question-bank.service.js';
import { groupResult, neededToPass, type Decision } from './results.js';

const WEEK = 7 * 86_400_000;
export type Actor = { id: string; role: Role };

const withTest = {
  job: { select: { title: true } },
  testAttempts: {
    orderBy: { number: 'desc' },
    take: 1,
    include: {
      answers: { select: { position: true, choice: true, firstAt: true } },
      events: { select: { type: true, at: true, durationMs: true } },
      notices: {
        orderBy: { createdAt: 'desc' },
        select: { kind: true, status: true, detail: true, sentAt: true },
      },
      _count: { select: { photos: true } },
    },
  },
} satisfies Prisma.CandidateInclude;
type Person = Prisma.CandidateGetPayload<{ include: typeof withTest }>;

/** Everyone with a test, sorted into what HR has to do. */
@Injectable()
export class ResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly evaluations: EvaluationService,
    private readonly bank: QuestionBankService,
  ) {}

  async results(candidateId?: string) {
    const people = await this.prisma.candidate.findMany({
      where: {
        id: candidateId,
        OR: [{ awaitingTest: true }, { testAttempts: { some: {} } }],
      },
      include: withTest,
      orderBy: [{ matchScore: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
    });
    const runs = people.flatMap((p) => p.latestEvaluationId ?? []);
    const events = await this.prisma.evaluationEvent.findMany({
      where: { type: 'DELIVERY_REQUESTED', evaluationId: { in: runs } },
      orderBy: { createdAt: 'asc' },
      select: { evaluationId: true, data: true },
    });
    const mails = new Map(events.map((e) => [e.evaluationId, e.data as any]));
    const now = new Date();
    return people.map((p) =>
      this.row(p, mails.get(p.latestEvaluationId ?? ''), now),
    );
  }

  private row(person: Person, mail: any, now: Date) {
    const attempt = person.testAttempts.at(0) ?? null;
    const stage = candidateStage(person);
    const submitted = attempt?.status === 'SUBMITTED';
    const needed = attempt
      ? neededToPass(attempt.questionCount, attempt.passPercent)
      : null;
    const passed = submitted && attempt.score! >= needed!;
    const monitoring = submitted
      ? assess(
          attempt,
          attempt.events,
          attempt.answers,
          attempt.photosRemovedAt ? 1 : attempt._count.photos,
        )
      : null;
    const decision = (attempt?.decision ?? null) as Decision | null;
    const data = person.parsedSkillsJson as any;
    return {
      candidateId: person.id,
      name: person.name,
      email: person.email,
      jobId: person.jobId,
      jobTitle: person.job.title,
      appliedAt: person.createdAt,
      cvScore: person.matchScore,
      /** Sending any mail needs HR to have approved the CV evaluation. */
      cvApproved: data?.evaluation?.approvalStatus === 'APPROVED',
      attemptId: attempt?.id ?? null,
      number: attempt?.number ?? null,
      state: !attempt
        ? ('AWAITING_CV' as const)
        : attempt.status !== 'SCHEDULED'
          ? (attempt.status as 'IN_PROGRESS' | 'SUBMITTED')
          : now < attempt.opensAt
            ? ('WAITING' as const)
            : now > attempt.closesAt
              ? ('MISSED' as const)
              : ('OPEN' as const),
      opensAt: attempt?.opensAt ?? null,
      closesAt: attempt?.closesAt ?? null,
      submittedAt: attempt?.submittedAt ?? null,
      score: attempt?.score ?? null,
      questionCount: attempt?.questionCount ?? null,
      needed,
      passPercent: attempt?.passPercent ?? null,
      passed,
      monitoring,
      skillScores: submitted
        ? scoreBySkill(attempt.paper as PaperQuestion[], attempt.answers)
        : [],
      supportAt: attempt?.supportAt ?? null,
      invited: !!attempt?.notices.some((n) => n.status === 'SENT'),
      notice: attempt?.notices.at(0) ?? null,
      decision,
      closed: ['REJECTED', 'TALENT_POOL'].includes(stage) ? stage : null,
      /** Turned down by the system for not taking the test in time. */
      autoClosed: closedForTest(data),
      interviewAt:
        stage === 'INTERVIEW' ? (data?.interviewSchedule?.time ?? null) : null,
      mail: mail
        ? {
            kind:
              mail.action === 'INTERVIEW'
                ? ('INTERVIEW' as const)
                : ('RESULT' as const),
            status: String(mail.status),
          }
        : null,
      ...groupResult({
        submitted,
        passed,
        level: monitoring?.level ?? null,
        decision,
        stage,
        sending: ['PENDING', 'PROCESSING', 'UNKNOWN'].includes(mail?.status),
      }),
    };
  }

  /**
   * What is left to do is counted from the lists that the tabs show. Steps
   * someone has passed stay counted when HR gives them another test.
   */
  async overview(now = new Date()) {
    const since = new Date(now.getTime() - WEEK);
    const [rows, jobs, drafts, applied, approved, invited, taken] =
      await Promise.all([
        this.results(),
        this.bank.jobs(),
        this.prisma.testQuestion.count({ where: { status: 'DRAFT' } }),
        this.prisma.candidate.count({ where: { createdAt: { gte: since } } }),
        this.prisma.testQuestion.count({ where: { status: 'APPROVED' } }),
        this.prisma.candidate.count({
          where: {
            createdAt: { gte: since },
            testAttempts: { some: { notices: { some: { status: 'SENT' } } } },
          },
        }),
        this.prisma.testAttempt.findMany({
          where: {
            status: 'SUBMITTED',
            candidate: { createdAt: { gte: since } },
          },
          select: {
            candidateId: true,
            score: true,
            questionCount: true,
            passPercent: true,
          },
        }),
      ]);
    const todo = (kind: string) => rows.filter((r) => r.todo === kind).length;
    const recent = rows.filter((r) => r.appliedAt >= since);
    const done = recent.filter((r) => r.state === 'SUBMITTED');
    const people = (list: { candidateId: string }[]) =>
      new Set(list.map((t) => t.candidateId)).size;
    const counts = {
      review: todo('REVIEW'),
      interview: todo('INTERVIEW'),
      confirm: todo('CONFIRM'),
      shortJobs: jobs.filter((j) => j.state === 'SHORT').length,
      drafts,
    };
    return {
      steps: {
        applied,
        invited,
        submitted: people(taken),
        passed: people(
          taken.filter(
            (t) => t.score! >= neededToPass(t.questionCount, t.passPercent),
          ),
        ),
        interview: done.filter((r) => r.group === 'INTERVIEW').length,
      },
      todo: counts,
      tabs: {
        todo: Object.values(counts).reduce((a, b) => a + b, 0),
        jobs: jobs.length,
        questions: approved,
        results: rows.length,
      },
    };
  }

  /** Records who decided. Only NOT_PASSED with notify starts a mail. */
  async decide(attemptId: string, dto: DecisionDto, actor: Actor) {
    const candidateId = await this.candidateOf(attemptId);
    this.check(await this.current(attemptId, candidateId), dto);
    // Before anything is recorded, so a refusal leaves no half decision.
    if (dto.decision === 'NOT_PASSED' && dto.notify)
      await this.evaluations.approveForTest(candidateId, actor);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM candidates WHERE id=${candidateId} FOR UPDATE`;
      const row = await this.current(attemptId, candidateId);
      this.check(row, dto);
      const reason = dto.reason?.trim() ?? '';
      if (row.decision === dto.decision) return;
      await tx.testAttempt.update({
        where: { id: attemptId },
        data: { decision: dto.decision },
      });
      await tx.testAttemptChange.create({
        data: {
          attemptId,
          action: dto.decision,
          reason,
          detail: {},
          actorId: actor.id,
        },
      });
    });
    const mail =
      dto.decision === 'NOT_PASSED' && dto.notify
        ? await this.mail(() =>
            this.evaluations.followup(
              candidateId,
              'TALENT_POOL',
              {
                stage: 'TECHNICAL_TEST',
                decision: 'REJECT',
              },
              { id: attemptId, decision: dto.decision },
            ),
          )
        : null;
    return { decided: true, mail };
  }

  private check(
    row: Awaited<ReturnType<ResultsService['current']>>,
    dto: DecisionDto,
  ) {
    if (row.state !== 'SUBMITTED')
      throw new ConflictException('Ứng viên chưa nộp bài thi này.');
    if (row.closed || row.group === 'INTERVIEW')
      throw new ConflictException(
        'Hồ sơ đã hẹn phỏng vấn hoặc đã kết thúc, không đổi được kết quả.',
      );
    if (
      row.mail &&
      ['PENDING', 'PROCESSING', 'UNKNOWN'].includes(row.mail.status)
    )
      throw new ConflictException(
        'Có thư đang gửi hoặc chưa rõ kết quả. Hãy kiểm tra Hộp thư HR trước.',
      );
    if (dto.decision === 'ACCEPTED' && !row.passed)
      throw new ConflictException(
        'Điểm chưa đạt. Nếu vẫn muốn mời, hãy dùng "Vẫn mời phỏng vấn".',
      );
    if (dto.decision === 'INVITE_ANYWAY' && row.passed)
      throw new ConflictException('Ứng viên này đã đủ điểm.');
    const reason = dto.reason?.trim() ?? '';
    // Against the score, in either direction, HR says why.
    if (
      reason.length < 5 &&
      (dto.decision === 'INVITE_ANYWAY' ||
        (dto.decision === 'NOT_PASSED' && row.passed))
    )
      throw new BadRequestException('Hãy ghi lý do, ít nhất 5 ký tự.');
  }

  /** The one button after a pass: the existing interview mail, nothing else. */
  async interview(attemptId: string, dto: InterviewDto, actor: Actor) {
    const candidateId = await this.candidateOf(attemptId);
    const row = await this.current(attemptId, candidateId);
    if (row.group === 'REVIEW')
      throw new ConflictException(
        'Bài thi có cảnh báo. Hãy xem và chấp nhận kết quả trước khi mời.',
      );
    if (row.todo !== 'INTERVIEW')
      throw new ConflictException('Ứng viên này không ở bước mời phỏng vấn.');
    await this.evaluations.approveForTest(candidateId, actor);
    const mail = await this.evaluations.followup(
      candidateId,
      'INTERVIEW',
      {
        ...dto,
      },
      { id: attemptId, decision: row.decision },
    );
    return { mail };
  }

  /** The decision stays even when its mail could not be started. */
  private async mail(send: () => Promise<{ success: boolean }>) {
    try {
      return await send();
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof ConflictException ||
        error instanceof ForbiddenException
      )
        return { success: false, message: error.message };
      throw error;
    }
  }
  private async candidateOf(attemptId: string) {
    const attempt = await this.prisma.testAttempt.findUnique({
      where: { id: attemptId },
      select: { candidateId: true },
    });
    if (!attempt) throw new NotFoundException('Không tìm thấy bài thi.');
    return attempt.candidateId;
  }
  private async current(attemptId: string, candidateId: string) {
    const [row] = await this.results(candidateId);
    if (row?.attemptId !== attemptId)
      throw new ConflictException('Ứng viên đã có lượt thi mới hơn.');
    return row;
  }
}
