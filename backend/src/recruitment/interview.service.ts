import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateInterviewDto } from './dto/interview.dto.js';
import { cleanQuestions, draftQuestions } from './interview-questions.js';

const withQuestions = {
  questions: { orderBy: { position: 'asc' } },
} satisfies Prisma.InterviewSessionInclude;

function ensureRecruiting(value: unknown) {
  const data = value as any;
  if (data?.rejection?.status === 'REJECTED' || data?.talentPool?.tier)
    throw new ConflictException('Hồ sơ đã kết thúc tuyển dụng.');
}
// An approved session stops being open once its deadline passes.
const openSession = (
  candidateId: string,
): Prisma.InterviewSessionWhereInput => ({
  candidateId,
  OR: [
    { status: 'DRAFT' },
    { status: 'APPROVED', deadline: { gt: new Date() } },
  ],
});

@Injectable()
export class InterviewService {
  constructor(private readonly prisma: PrismaService) {}

  async create(candidateId: string, actorId: string) {
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      select: {
        latestEvaluationId: true,
        parsedSkillsJson: true,
        job: { select: { title: true } },
      },
    });
    if (!candidate) throw new NotFoundException('Không tìm thấy hồ sơ.');
    ensureRecruiting(candidate.parsedSkillsJson);
    await this.ensureNoOpenSession(this.prisma, candidateId);
    const run = candidate.latestEvaluationId
      ? await this.prisma.evaluationRun.findUnique({
          where: { id: candidate.latestEvaluationId },
          select: { id: true, report: true },
        })
      : null;
    // The model can take a minute, so it runs before the row lock is taken.
    const draft = await draftQuestions(candidate.job.title, run?.report);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM candidates WHERE id=${candidateId} FOR UPDATE`;
      await this.ensureNoOpenSession(tx, candidateId);
      return tx.interviewSession.create({
        data: {
          candidateId,
          evaluationId: run?.id,
          errorCode: draft.errorCode,
          createdBy: actorId,
          questions: {
            create: draft.questions.map((q, i) => ({ ...q, position: i + 1 })),
          },
        },
        include: withQuestions,
      });
    });
  }

  async list(candidateId: string) {
    return this.prisma.interviewSession.findMany({
      where: { candidateId },
      orderBy: { createdAt: 'desc' },
      include: withQuestions,
    });
  }

  async update(id: string, dto: UpdateInterviewDto, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.interviewSession.findUnique({ where: { id } });
      if (!found) throw new NotFoundException('Không tìm thấy buổi phỏng vấn.');
      await tx.$queryRaw`SELECT id FROM candidates WHERE id=${found.candidateId} FOR UPDATE`;
      const session = await tx.interviewSession.findUniqueOrThrow({
        where: { id },
        include: {
          _count: { select: { questions: true } },
          candidate: { select: { parsedSkillsJson: true } },
        },
      });
      if (session.status !== 'DRAFT')
        throw new ConflictException(
          'Buổi phỏng vấn đã duyệt nên câu hỏi đã khóa.',
        );
      let count = session._count.questions;
      if (dto.questions) {
        const cleaned = cleanQuestions(dto.questions);
        if (!cleaned)
          throw new BadRequestException(
            'Mỗi câu hỏi cần từ 10 ký tự, không trùng nhau và có 2–4 ý cần có khác nhau.',
          );
        await tx.interviewQuestion.deleteMany({ where: { sessionId: id } });
        await tx.interviewQuestion.createMany({
          data: cleaned.map((q, i) => ({
            ...q,
            sessionId: id,
            position: i + 1,
            prepSeconds: dto.questions![i].prepSeconds,
            maxSeconds: dto.questions![i].maxSeconds,
            maxTakes: dto.questions![i].maxTakes,
          })),
        });
        count = cleaned.length;
      }
      const deadline = dto.deadline ? new Date(dto.deadline) : session.deadline;
      if (dto.deadline && !(deadline!.getTime() > Date.now()))
        throw new BadRequestException('Hạn nộp phải ở trong tương lai.');
      if (dto.approve) {
        ensureRecruiting(session.candidate.parsedSkillsJson);
        if (!count)
          throw new BadRequestException('Cần ít nhất một câu hỏi để duyệt.');
        if (!deadline || !(deadline.getTime() > Date.now()))
          throw new BadRequestException(
            'Cần hạn nộp trong tương lai trước khi duyệt.',
          );
      }
      return tx.interviewSession.update({
        where: { id },
        data: {
          deadline,
          ...(dto.approve
            ? {
                status: 'APPROVED',
                approvedBy: actorId,
                approvedAt: new Date(),
              }
            : {}),
        },
        include: withQuestions,
      });
    });
  }

  /** Candidate view. Fields are copied one by one so HR-only data cannot leak. */
  async forCandidate(candidateId: string) {
    const session = await this.prisma.interviewSession.findFirst({
      where: {
        candidateId,
        status: 'APPROVED',
        deadline: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        deadline: true,
        candidate: { select: { parsedSkillsJson: true } },
        questions: {
          orderBy: { position: 'asc' },
          select: {
            id: true,
            position: true,
            text: true,
            prepSeconds: true,
            maxSeconds: true,
            maxTakes: true,
          },
        },
      },
    });
    const data = session?.candidate.parsedSkillsJson as any;
    if (
      !session ||
      data?.rejection?.status === 'REJECTED' ||
      data?.talentPool?.tier
    )
      return { interview: null };
    return {
      interview: {
        id: session.id,
        deadline: session.deadline,
        questions: session.questions.map((q) => ({
          id: q.id,
          position: q.position,
          text: q.text,
          prepSeconds: q.prepSeconds,
          maxSeconds: q.maxSeconds,
          maxTakes: q.maxTakes,
        })),
      },
    };
  }

  private async ensureNoOpenSession(
    db: Prisma.TransactionClient,
    candidateId: string,
  ) {
    const open = await db.interviewSession.findFirst({
      where: openSession(candidateId),
      select: { id: true },
    });
    if (open)
      throw new ConflictException('Ứng viên đang có một buổi phỏng vấn mở.');
  }
}
