import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, type QuestionGeneration } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { automaticRequiredSkills } from '../recruitment/automatic-rubric.js';
import { normalizeSkill, requirementGroups } from '../recruitment/scoring.js';
import type {
  GenerateDto,
  JobTestDto,
  QuestionDto,
  QuestionListDto,
} from './dto/assessment.dto.js';
import {
  AiError,
  draftModel,
  type AiCall,
  BATCH,
  listTopics,
  solveQuestion,
  writeQuestions,
} from './question-ai.js';
import { checkQuestion, keyOf, type Difficulty } from './question.js';
import { readQuestionFile } from './question-file.js';

const PAGE = 50;
const isDuplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

@Injectable()
export class QuestionBankService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('QuestionBank');
  private stopper?: AbortController;
  constructor(private readonly prisma: PrismaService) {}

  /** A run cannot survive a restart. Its finished questions are already drafts. */
  async onModuleInit() {
    await this.prisma.questionGeneration.updateMany({
      where: { status: 'RUNNING' },
      data: {
        status: 'STOPPED',
        errorCode: 'RESTARTED',
        finishedAt: new Date(),
      },
    });
  }
  onModuleDestroy() {
    this.stopper?.abort();
  }

  async list({ status, skill, q, page = 1 }: QuestionListDto) {
    const where: Prisma.TestQuestionWhereInput = {
      status,
      skill: skill || undefined,
      ...(q?.trim()
        ? { text: { contains: q.trim(), mode: 'insensitive' } }
        : {}),
    };
    const [items, total, groups] = await Promise.all([
      this.prisma.testQuestion.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * PAGE,
        take: PAGE,
        omit: { textKey: true },
      }),
      this.prisma.testQuestion.count({ where }),
      this.prisma.testQuestion.groupBy({
        by: ['skill', 'status'],
        _count: true,
        orderBy: { skill: 'asc' },
      }),
    ]);
    return {
      items,
      total,
      pages: Math.max(1, Math.ceil(total / PAGE)),
      counts: groups.map((g) => ({
        skill: g.skill,
        status: g.status,
        count: g._count,
      })),
    };
  }

  async create(dto: QuestionDto, actorId: string) {
    const question = this.valid(dto);
    try {
      return await this.prisma.testQuestion.create({
        data: {
          ...question,
          textKey: keyOf(question.text),
          createdBy: actorId,
        },
      });
    } catch (error) {
      if (isDuplicate(error))
        throw new ConflictException('Câu hỏi này đã có trong ngân hàng.');
      throw error;
    }
  }

  /** An edited question needs approval again. Tests already drawn keep their copy. */
  async update(id: string, dto: QuestionDto) {
    const question = this.valid(dto);
    try {
      return await this.prisma.testQuestion.update({
        where: { id },
        data: {
          ...question,
          textKey: keyOf(question.text),
          status: 'DRAFT',
          approvedBy: null,
          approvedAt: null,
          aiAgrees: null,
          aiAnswer: null,
        },
      });
    } catch (error) {
      if (isDuplicate(error))
        throw new ConflictException('Câu hỏi này đã có trong ngân hàng.');
      throw this.missing(error);
    }
  }

  async approve(ids: string[], actorId: string) {
    const unique = [...new Set(ids)];
    // Doubtful AI answers need a look one by one, not a bulk click.
    if (
      unique.length > 1 &&
      (await this.prisma.testQuestion.count({
        where: { id: { in: unique }, status: 'DRAFT', aiAgrees: false },
      }))
    )
      throw new BadRequestException(
        'Câu có đáp án cần kiểm tra phải được duyệt riêng từng câu.',
      );
    const { count } = await this.prisma.testQuestion.updateMany({
      where: { id: { in: unique }, status: { not: 'APPROVED' } },
      data: {
        status: 'APPROVED',
        approvedBy: actorId,
        approvedAt: new Date(),
      },
    });
    return { approved: count };
  }

  async retire(id: string) {
    try {
      return await this.prisma.testQuestion.update({
        where: { id },
        data: { status: 'RETIRED' },
      });
    } catch (error) {
      throw this.missing(error);
    }
  }

  /** Without save, only reports what would happen to each row. */
  async importFile(buffer: Buffer, save: boolean, actorId: string) {
    const rows = await readQuestionFile(buffer);
    const good = rows.flatMap((r) =>
      r.error === undefined
        ? [{ row: r.row, question: r.question, key: keyOf(r.question.text) }]
        : [],
    );
    const known = new Set(
      (
        await this.prisma.testQuestion.findMany({
          where: { textKey: { in: good.map((g) => g.key) } },
          select: { textKey: true },
        })
      ).map((k) => k.textKey),
    );
    const report = rows.map((r) =>
      r.error === undefined && known.has(keyOf(r.question.text))
        ? { row: r.row, text: r.text, error: 'Đã có trong ngân hàng.' }
        : r,
    );
    let saved = 0;
    if (save)
      saved = (
        await this.prisma.testQuestion.createMany({
          data: good
            .filter((g) => !known.has(g.key))
            .map((g) => ({
              ...g.question,
              textKey: g.key,
              source: 'IMPORT',
              createdBy: actorId,
            })),
          skipDuplicates: true,
        })
      ).count;
    return { rows: report, saved };
  }

  async progress() {
    return {
      generation: await this.prisma.questionGeneration.findFirst({
        orderBy: { startedAt: 'desc' },
      }),
    };
  }
  stop() {
    this.stopper?.abort();
    return this.progress();
  }

  /** Runs in the background, because a full set can take half an hour. */
  async generate(dto: GenerateDto, actorId: string) {
    const skills = [...new Set(dto.skills.map(normalizeSkill))].filter(Boolean);
    if (!skills.length)
      throw new BadRequestException('Chọn ít nhất một kỹ năng.');
    if (this.stopper)
      throw new ConflictException('AI đang tạo một bộ câu hỏi khác.');
    const stopper = (this.stopper = new AbortController());
    const { signal } = stopper;
    try {
      const run = await this.prisma.questionGeneration.create({
        data: { target: dto.count, createdBy: actorId },
      });
      void this.fill(run, skills, dto.difficulty, actorId, signal)
        .then(() => ({ status: 'DONE' }))
        .catch((error) => {
          if (signal.aborted) return { status: 'STOPPED' };
          const errorCode = error instanceof AiError ? error.code : 'FAILED';
          this.logger.warn(`Question generation failed (${errorCode})`);
          return { status: 'FAILED', errorCode };
        })
        .then((end) => this.record(run, { ...end, finishedAt: new Date() }))
        .catch(() => this.logger.error('Could not save generation result'))
        .finally(() => {
          this.stopper = undefined;
        });
      return { generation: run };
    } catch (error) {
      this.stopper = undefined;
      throw error;
    }
  }
  private record(
    {
      id,
      created,
      disagreed,
      duplicates,
      invalid,
      fallback,
    }: QuestionGeneration,
    end: object = {},
  ) {
    return this.prisma.questionGeneration.update({
      where: { id },
      data: { created, disagreed, duplicates, invalid, fallback, ...end },
    });
  }

  private async fill(
    state: QuestionGeneration,
    skills: string[],
    difficulty: Difficulty | 'MIXED',
    actorId: string,
    signal: AbortSignal,
  ) {
    const call: AiCall = {
      signal,
      model: draftModel(),
      fellBack: (model) => {
        state.fallback = model;
      },
    };
    const mix: Difficulty[] = ['EASY', 'MEDIUM', 'HARD', 'MEDIUM'];
    const seen = new Map<string, string[]>();
    for (const skill of skills)
      seen.set(
        skill,
        (
          await this.prisma.testQuestion.findMany({
            where: { skill },
            orderBy: { createdAt: 'asc' },
            select: { text: true },
          })
        ).map((q) => q.text),
      );
    // Dropped questions are replaced, but not forever.
    const rounds = Math.ceil((state.target / BATCH) * 2.5) + skills.length;
    const perSkill = Math.min(15, Math.ceil(rounds / skills.length) + 1);
    const topics = new Map<string, string[]>();
    for (let i = 0; i < rounds && state.created < state.target; i++) {
      const skill = skills[i % skills.length];
      const turn = Math.floor(i / skills.length);
      if (!topics.has(skill))
        topics.set(skill, await listTopics(skill, perSkill, call));
      const list = topics.get(skill)!;
      const level =
        difficulty === 'MIXED' ? mix[turn % mix.length] : difficulty;
      const topic = list.length ? list[turn % list.length] : skill;
      const batch = await writeQuestions(skill, level, topic, call);
      state.invalid += batch.invalid;
      for (const question of batch.questions) {
        if (state.created >= state.target) break;
        if (seen.get(skill)!.some((old) => alike(old, question.text))) {
          state.duplicates++;
          continue;
        }
        const aiAnswer = await solveQuestion(question, call);
        signal.throwIfAborted();
        // No usable second answer counts as doubt too.
        const aiAgrees = aiAnswer === question.correct;
        try {
          await this.prisma.testQuestion.create({
            data: {
              ...question,
              textKey: keyOf(question.text),
              source: 'AI',
              aiAnswer,
              aiAgrees,
              createdBy: actorId,
            },
          });
        } catch (error) {
          if (!isDuplicate(error)) throw error;
          state.duplicates++;
          continue;
        }
        seen.get(skill)!.push(question.text);
        state.created++;
        if (!aiAgrees) state.disagreed++;
        await this.record(state);
      }
      await this.record(state);
    }
  }

  async jobs() {
    const [jobs, groups] = await Promise.all([
      this.prisma.jobPost.findMany({
        include: { test: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.approvedBySkill(),
    ]);
    return jobs.map((job) => {
      const suggested = requirementGroups(automaticRequiredSkills(job)).flatMap(
        (g) => g.choices,
      );
      return {
        id: job.id,
        title: job.title,
        status: job.status,
        suggestedSkills: [...new Set(suggested)],
        test: job.test,
        approved: job.test ? countFor(groups, job.test.skills) : 0,
      };
    });
  }

  async saveJobTest(jobId: string, dto: JobTestDto, actorId: string) {
    if (!(await this.prisma.jobPost.findUnique({ where: { id: jobId } })))
      throw new NotFoundException('Không tìm thấy tin tuyển dụng.');
    if (dto.closeAfterDays < dto.openAfterDays)
      throw new BadRequestException('Ngày đóng phải từ ngày mở trở đi.');
    const skills = [...new Set(dto.skills.map(normalizeSkill))].filter(Boolean);
    const approved = countFor(await this.approvedBySkill(), skills);
    if (dto.enabled && approved < dto.questionCount)
      throw new BadRequestException(
        `Mới có ${approved}/${dto.questionCount} câu đã duyệt cho các kỹ năng này nên chưa bật được bài thi.`,
      );
    const data = { ...dto, skills, updatedBy: actorId };
    const test = await this.prisma.jobTest.upsert({
      where: { jobId },
      create: { ...data, jobId },
      update: data,
    });
    return { test, approved };
  }

  private async approvedBySkill() {
    const groups = await this.prisma.testQuestion.groupBy({
      by: ['skill'],
      where: { status: 'APPROVED' },
      _count: true,
    });
    return new Map(groups.map((g) => [g.skill, g._count]));
  }

  private valid(dto: QuestionDto) {
    const checked = checkQuestion(dto);
    if (checked.error !== undefined)
      throw new BadRequestException(checked.error);
    return checked.question;
  }
  private missing(error: unknown) {
    return error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
      ? new NotFoundException('Không tìm thấy câu hỏi.')
      : error;
  }
}

const countFor = (groups: Map<string, number>, skills: unknown) =>
  (skills as string[]).reduce((sum, s) => sum + (groups.get(s) ?? 0), 0);

const words = (text: string) => new Set(keyOf(text).split(' '));
/** Small models often return an earlier question with a word or two changed. */
export function alike(a: string, b: string) {
  const x = words(a);
  const y = words(b);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared) >= 0.75;
}
