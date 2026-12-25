import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { join } from 'node:path';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  InterviewAlternativeDto,
  UpdateInterviewDto,
} from './dto/interview.dto.js';
import { convertClip, folder, removeClip } from './interview-media.js';
import { cleanQuestions, draftQuestions } from './interview-questions.js';

// Only submitted takes reach HR; abandoned ones hold no video.
const withQuestions = {
  questions: {
    orderBy: { position: 'asc' },
    include: {
      answers: {
        where: { videoPath: { not: null } },
        select: {
          id: true,
          take: true,
          duration: true,
          metrics: true,
          updatedAt: true,
        },
      },
    },
  },
} satisfies Prisma.InterviewSessionInclude;

// A recording can be lost with a closed tab or a dead battery. One extra take
// covers that without letting a candidate restart forever.
const SPARE_TAKES = 1;
const isClosed = (value: unknown) => {
  const data = value as any;
  return data?.rejection?.status === 'REJECTED' || !!data?.talentPool?.tier;
};
function ensureRecruiting(value: unknown) {
  if (isClosed(value))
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
      await this.lock(tx, candidateId);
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
      await this.lock(tx, found.candidateId);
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

  /** Keeps every row and video; the candidate just stops seeing the session. */
  async cancel(id: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.interviewSession.findUnique({ where: { id } });
      if (!found) throw new NotFoundException('Không tìm thấy buổi phỏng vấn.');
      await this.lock(tx, found.candidateId);
      const session = await tx.interviewSession.findUniqueOrThrow({
        where: { id },
      });
      if (!['DRAFT', 'APPROVED'].includes(session.status))
        throw new ConflictException(
          'Chỉ hủy được buổi phỏng vấn chưa nộp và chưa hủy.',
        );
      return tx.interviewSession.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledBy: actorId,
          cancelledAt: new Date(),
        },
        include: withQuestions,
      });
    });
  }

  async answerFile(sessionId: string, answerId: string, kind: string) {
    if (kind !== 'portrait' && kind !== 'video') throw new NotFoundException();
    const answer = await this.prisma.interviewAnswer.findFirst({
      where: {
        id: answerId,
        videoPath: { not: null },
        question: { sessionId },
      },
      select: { videoPath: true },
    });
    if (!answer?.videoPath) throw new NotFoundException();
    return join(
      folder(answer.videoPath),
      kind === 'portrait' ? 'portrait.jpg' : 'intro.mp4',
    );
  }

  /** Counts a take before recording starts, so a reload cannot reset the limit. */
  async beginTake(candidateId: string, questionId: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, candidateId);
      const question = await this.answerable(
        tx,
        candidateId,
        questionId,
        new Date(),
      );
      const takesUsed = question.answers.length + 1;
      if (takesUsed > question.maxTakes + SPARE_TAKES)
        throw new ConflictException('Bạn đã dùng hết số lần quay của câu này.');
      await tx.interviewAnswer.create({
        data: { questionId, take: takesUsed },
      });
      return { takesUsed };
    });
  }

  async submitAnswer(
    candidateId: string,
    questionId: string,
    buffer: Buffer,
    raw: string,
  ) {
    // Uploads that arrive in time stay valid while the clip is being converted.
    const arrived = new Date();
    const question = await this.answerable(
      this.prisma,
      candidateId,
      questionId,
      arrived,
    );
    if (!question.answers.length)
      throw new ConflictException('Câu này chưa bắt đầu quay.');
    const clip = await convertClip(buffer, raw, {
      min: 3,
      max: question.maxSeconds,
      slack: 2,
      message: `Câu trả lời cần đủ âm thanh và hình ảnh, dài từ 3 đến ${question.maxSeconds} giây.`,
    });
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lock(tx, candidateId);
        const current = await this.answerable(
          tx,
          candidateId,
          questionId,
          arrived,
        );
        await tx.interviewAnswer.update({
          where: { id: current.answers[0].id },
          data: {
            videoPath: clip.id,
            duration: Math.round(clip.duration * 10) / 10,
            metrics: clip.metrics,
          },
        });
        const remaining = await tx.interviewQuestion.count({
          where: {
            sessionId: current.sessionId,
            answers: { none: { videoPath: { not: null } } },
          },
        });
        if (!remaining)
          await tx.interviewSession.update({
            where: { id: current.sessionId },
            data: { status: 'SUBMITTED', submittedAt: new Date() },
          });
        return { success: true, completed: !remaining };
      });
    } catch (error) {
      await removeClip(clip.id);
      throw error;
    }
  }

  /** Records the request for HR. Nothing is sent to anyone. */
  async requestAlternative(candidateId: string, dto: InterviewAlternativeDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, candidateId);
      const session = await tx.interviewSession.findFirst({
        where: {
          candidateId,
          status: 'APPROVED',
          deadline: { gt: new Date() },
        },
        select: {
          id: true,
          candidate: { select: { parsedSkillsJson: true } },
        },
      });
      if (!session)
        throw new ConflictException('Không có buổi phỏng vấn đang mở.');
      ensureRecruiting(session.candidate.parsedSkillsJson);
      await tx.interviewSession.update({
        where: { id: session.id },
        data: {
          alternative: dto.preference,
          alternativeNote: dto.note?.trim() || null,
          alternativeAt: new Date(),
        },
      });
      return { success: true };
    });
  }

  private lock(tx: Prisma.TransactionClient, candidateId: string) {
    return tx.$queryRaw`SELECT id FROM candidates WHERE id=${candidateId} FOR UPDATE`;
  }

  /** The question with its takes, newest first, if it can still be answered. */
  private async answerable(
    db: Prisma.TransactionClient,
    candidateId: string,
    questionId: string,
    at: Date,
  ) {
    const question = await db.interviewQuestion.findFirst({
      where: { id: questionId, session: { candidateId } },
      include: {
        answers: { orderBy: { take: 'desc' } },
        session: {
          select: {
            status: true,
            deadline: true,
            candidate: { select: { parsedSkillsJson: true } },
          },
        },
      },
    });
    // Drafts are answered like unknown ids, so their existence does not leak.
    if (!question || question.session.status === 'DRAFT')
      throw new NotFoundException('Không tìm thấy câu hỏi.');
    ensureRecruiting(question.session.candidate.parsedSkillsJson);
    if (question.answers.some((a) => a.videoPath))
      throw new ConflictException('Câu này đã được gửi.');
    if (question.session.status !== 'APPROVED')
      throw new ConflictException('Buổi phỏng vấn đã đóng.');
    if (!question.session.deadline || question.session.deadline <= at)
      throw new ConflictException('Đã hết hạn nộp.');
    return question;
  }

  /** Candidate view. Fields are copied one by one so HR-only data cannot leak. */
  async forCandidate(candidateId: string) {
    const session = await this.prisma.interviewSession.findFirst({
      where: {
        candidateId,
        OR: [
          { status: 'APPROVED', deadline: { gt: new Date() } },
          { status: 'SUBMITTED' },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        deadline: true,
        alternative: true,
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
            answers: { select: { videoPath: true } },
          },
        },
      },
    });
    if (!session || isClosed(session.candidate.parsedSkillsJson))
      return { interview: null };
    return {
      interview: {
        id: session.id,
        status: session.status,
        deadline: session.deadline,
        alternative: session.alternative,
        questions: session.questions.map((q) => ({
          id: q.id,
          position: q.position,
          text: q.text,
          prepSeconds: q.prepSeconds,
          maxSeconds: q.maxSeconds,
          maxTakes: q.maxTakes,
          submitted: q.answers.some((a) => !!a.videoPath),
          takesUsed: q.answers.length,
          canRecord: q.answers.length < q.maxTakes + SPARE_TAKES,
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
