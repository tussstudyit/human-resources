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
import { requirementGroups } from '../recruitment/scoring.js';
import {
  examState,
  proposeBlueprint,
  shortages,
  totalOf,
  type BlueprintRow,
  type Stock,
} from './blueprint.js';
import type {
  GenerateDto,
  JobTestDto,
  ProposalDto,
  QuestionDto,
  QuestionListDto,
} from './dto/assessment.dto.js';
import { analyseJob, sourceHash } from './job-analysis.js';
import {
  AiError,
  draftModel,
  type AiCall,
  BATCH,
  listTopics,
  solveQuestion,
  writeQuestions,
} from './question-ai.js';
import {
  checkQuestion,
  DIFFICULTIES,
  keyOf,
  type Difficulty,
} from './question.js';
import { readQuestionFile } from './question-file.js';
import { canonicalSkill, skillKey, uniqueSkills } from './skills.js';

const PAGE = 50;
/** HR waits on the page for this, so it cannot take as long as drafting. */
const ANALYSIS_MS = 180_000;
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

  async list({ status, skill, difficulty, q, page = 1 }: QuestionListDto) {
    const asOf = new Date();
    const where: Prisma.TestQuestionWhereInput = {
      status,
      difficulty,
      skill: skill ? { in: await this.spellings([skill]) } : undefined,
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
        by: ['skill', 'status', 'difficulty'],
        _count: true,
        orderBy: { skill: 'asc' },
      }),
    ]);
    const usage = await this.usage(items.map((q) => q.id));
    return {
      /** Approving sends this back, so nobody approves what they did not see. */
      asOf,
      items: items.map((q) => ({
        ...q,
        skill: canonicalSkill(q.skill),
        used: usage.get(q.id)?.used ?? 0,
        correctRate: usage.get(q.id)?.rate ?? null,
        flag: questionFlag(usage.get(q.id)),
      })),
      total,
      pages: Math.max(1, Math.ceil(total / PAGE)),
      counts: groups.map((g) => ({
        skill: canonicalSkill(g.skill),
        status: g.status,
        difficulty: g.difficulty,
        count: g._count,
      })),
    };
  }

  /**
   * How often submitted tests used a question and how often it was right.
   * No answer counts as wrong. Tests taken before a text edit are left out.
   */
  private async usage(ids: string[]) {
    if (!ids.length) return new Map<string, { used: number; rate: number }>();
    const rows = await this.prisma.$queryRaw<
      { id: string; used: number; correct: number }[]
    >`SELECT q.id, count(*)::int AS used,
        (count(*) FILTER (WHERE a.choice = (p.item->>'correct')::int))::int AS correct
      FROM test_attempts t
      CROSS JOIN LATERAL jsonb_array_elements(t.paper) WITH ORDINALITY AS p(item, n)
      JOIN test_questions q ON q.id = p.item->>'id' AND q.text = p.item->>'text'
      LEFT JOIN test_answers a ON a."attemptId" = t.id AND a.position = p.n - 1
      WHERE t.status = 'SUBMITTED' AND q.id IN (${Prisma.join(ids)})
      GROUP BY q.id`;
    return new Map(
      rows.map((r) => [
        r.id,
        { used: r.used, rate: Math.round((100 * r.correct) / r.used) },
      ]),
    );
  }

  /** Every way the library spells these skills, for rows saved long ago. */
  private async spellings(skills: string[]) {
    const wanted = new Set(skills.map(skillKey));
    return (
      await this.prisma.testQuestion.findMany({
        distinct: ['skill'],
        select: { skill: true },
      })
    )
      .map((q) => q.skill)
      .filter((name) => wanted.has(skillKey(name)));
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
          explanation: question.explanation ?? null,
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

  async approve(ids: string[], asOf: Date, actorId: string) {
    const unique = [...new Set(ids)];
    // Doubtful AI answers need a look one by one, not a bulk click.
    if (
      unique.length > 1 &&
      (await this.prisma.testQuestion.count({
        where: {
          id: { in: unique },
          status: { not: 'APPROVED' },
          aiAgrees: false,
        },
      }))
    )
      throw new BadRequestException(
        'Câu có đáp án cần kiểm tra phải được duyệt riêng từng câu.',
      );
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.testQuestion.updateMany({
        where: {
          id: { in: unique },
          status: { not: 'APPROVED' },
          updatedAt: { lte: asOf },
        },
        data: {
          status: 'APPROVED',
          approvedBy: actorId,
          approvedAt: new Date(),
        },
      });
      if (count < unique.length)
        throw new ConflictException(
          'Có câu vừa được người khác sửa, duyệt hoặc ngưng. Chưa duyệt câu nào. Hãy tải lại trang và xem lại.',
        );
      return { approved: count };
    });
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
    const skills = uniqueSkills(dto.skills);
    const target = dto.levels ? totalOf([dto.levels]) : dto.count;
    if (target < 1 || target > 60)
      throw new BadRequestException('Mỗi lần tạo từ 1 đến 60 câu.');
    if (!skills.length)
      throw new BadRequestException('Chọn ít nhất một kỹ năng.');
    if (this.stopper)
      throw new ConflictException('AI đang tạo một bộ câu hỏi khác.');
    const stopper = (this.stopper = new AbortController());
    const { signal } = stopper;
    try {
      const run = await this.prisma.questionGeneration.create({
        data: { target, createdBy: actorId },
      });
      void this.fill(run, skills, dto, actorId, signal)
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
    { difficulty, levels }: GenerateDto,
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
    const left = levels && { ...levels };
    const seen = new Map<string, string[]>();
    for (const skill of skills)
      seen.set(
        skill,
        (
          await this.prisma.testQuestion.findMany({
            where: { skill: { in: await this.spellings([skill]) } },
            orderBy: { createdAt: 'asc' },
            select: { text: true },
          })
        ).map((q) => q.text),
      );
    signal.throwIfAborted();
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
      const level = left
        ? DIFFICULTIES.reduce((a, b) => (left[b] > left[a] ? b : a))
        : difficulty === 'MIXED'
          ? mix[turn % mix.length]
          : difficulty;
      const topic = list.length ? list[turn % list.length] : skill;
      const batch = await writeQuestions(skill, level, topic, call);
      state.invalid += batch.invalid;
      for (const question of batch.questions) {
        if (state.created >= state.target || (left && left[level] < 1)) break;
        if (seen.get(skill)!.some((old) => alike(old, question.text))) {
          state.duplicates++;
          continue;
        }
        const { answer: aiAnswer, reason } = await solveQuestion(
          question,
          call,
        );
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
              // Shown next to the answer it argues for, which may be another one.
              explanation: reason || null,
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
        if (left) left[level]--;
        if (!aiAgrees) state.disagreed++;
        await this.record(state);
      }
      await this.record(state);
    }
  }

  async jobs() {
    const [jobs, stock] = await Promise.all([
      this.prisma.jobPost.findMany({
        include: { test: true, analysis: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.approvedStock(),
    ]);
    return jobs.map(({ analysis, test, ...job }) => {
      const hash = sourceHash(job);
      const suggested = analysis
        ? (analysis.skills as { skill: string }[]).map((s) => s.skill)
        : requirementGroups(automaticRequiredSkills(job)).flatMap(
            (g) => g.choices,
          );
      return {
        id: job.id,
        title: job.title,
        status: job.status,
        suggestedSkills: uniqueSkills(suggested),
        analysis: analysis && {
          ...analysis,
          outdated: analysis.sourceHash !== hash,
        },
        test: test && {
          ...test,
          outdated: !!test.sourceHash && test.sourceHash !== hash,
        },
        approved: test ? countFor(stock, test.skills as string[]) : 0,
        ...examState(test, stock),
      };
    });
  }

  /** Saves what the post asks for. The test itself changes only when HR saves it. */
  async analyse(jobId: string, actorId: string) {
    const job = await this.prisma.jobPost.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Không tìm thấy tin tuyển dụng.');
    const { title, description, requirements } = job;
    const result = await analyseJob(
      { title, description, requirements },
      { model: draftModel(), signal: AbortSignal.timeout(ANALYSIS_MS) },
    );
    if (result.errorCode)
      this.logger.warn(`Job analysis used rules (${result.errorCode})`);
    // From the text that was read, so an edit made meanwhile still shows.
    const data = { ...result, sourceHash: sourceHash(job), createdBy: actorId };
    const analysis = await this.prisma.jobAnalysis.upsert({
      where: { jobId },
      create: { ...data, jobId },
      update: data,
    });
    return { analysis: { ...analysis, outdated: false } };
  }

  propose({ skills, count, level }: ProposalDto) {
    return {
      blueprint: proposeBlueprint(
        uniqueSkills(skills.map((s) => s.skill)).map((skill) => ({
          skill,
          required: skills.some(
            (s) => s.required && skillKey(s.skill) === skillKey(skill),
          ),
        })),
        count,
        level,
      ),
    };
  }

  async saveJobTest(jobId: string, dto: JobTestDto, actorId: string) {
    const job = await this.prisma.jobPost.findUnique({
      where: { id: jobId },
      include: { test: true, analysis: true },
    });
    if (!job) throw new NotFoundException('Không tìm thấy tin tuyển dụng.');
    if (dto.closeAfterDays < dto.openAfterDays)
      throw new BadRequestException('Ngày đóng phải từ ngày mở trở đi.');
    if (!dto.blueprint && job.test?.blueprint)
      throw new BadRequestException('Cần bảng số câu theo từng kỹ năng.');
    const blueprint = dto.blueprint && this.checkRows(dto);
    const skills = uniqueSkills(blueprint?.map((r) => r.skill) ?? dto.skills);
    const stock = await this.approvedStock();
    const approved = countFor(stock, skills);
    if (dto.enabled) {
      const missing = blueprint ? shortages(blueprint, stock) : [];
      if (missing.length)
        throw new BadRequestException(
          'Chưa bật được bài thi vì thư viện chưa đủ câu đã duyệt: ' +
            missing.join('; ') +
            '.',
        );
      if (approved < dto.questionCount)
        throw new BadRequestException(
          `Mới có ${approved}/${dto.questionCount} câu đã duyệt cho các kỹ năng này nên chưa bật được bài thi.`,
        );
    }
    const data = {
      enabled: dto.enabled,
      questionCount: dto.questionCount,
      durationMinutes: dto.durationMinutes,
      openAfterDays: dto.openAfterDays,
      closeAfterDays: dto.closeAfterDays,
      passPercent: dto.passPercent,
      skills,
      // Saving is not reading the post again: an old analysis stays old.
      ...(blueprint && {
        blueprint,
        sourceHash: job.analysis?.sourceHash ?? sourceHash(job),
      }),
      updatedBy: actorId,
    };
    const test = await this.prisma.jobTest.upsert({
      where: { jobId },
      create: { ...data, jobId },
      update: data,
    });
    return { test, approved };
  }
  private checkRows({ blueprint, questionCount }: JobTestDto): BlueprintRow[] {
    const rows = blueprint!.map((row) => ({
      skill: uniqueSkills([row.skill])[0],
      required: row.required,
      EASY: row.EASY,
      MEDIUM: row.MEDIUM,
      HARD: row.HARD,
    }));
    if (rows.some((r) => !r.skill))
      throw new BadRequestException('Có dòng chưa có tên kỹ năng.');
    if (new Set(rows.map((r) => skillKey(r.skill))).size < rows.length)
      throw new BadRequestException('Một kỹ năng chỉ được có một dòng.');
    if (rows.some((r) => !totalOf([r])))
      throw new BadRequestException(
        'Mỗi kỹ năng cần ít nhất một câu. Hãy bỏ kỹ năng không dùng.',
      );
    if (totalOf(rows) !== questionCount)
      throw new BadRequestException(
        `Các dòng cộng lại là ${totalOf(rows)} câu, khác số câu của đề (${questionCount}).`,
      );
    return rows;
  }

  private async approvedStock() {
    const groups = await this.prisma.testQuestion.groupBy({
      by: ['skill', 'difficulty'],
      where: { status: 'APPROVED' },
      _count: true,
    });
    const stock = new Map<string, Stock>();
    for (const { skill, difficulty, _count } of groups) {
      const key = skillKey(skill);
      const row = stock.get(key) ?? { EASY: 0, MEDIUM: 0, HARD: 0 };
      row[difficulty as Difficulty] += _count;
      stock.set(key, row);
    }
    return stock;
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

const countFor = (stock: Map<string, Stock>, skills: string[]) =>
  totalOf(
    [...new Set(skills.map(skillKey))].flatMap((s) => stock.get(s) ?? []),
  );

/** Fewer uses than this say nothing about a question. */
export const FLAG_AFTER = 10;
export const questionFlag = (usage?: { used: number; rate: number }) =>
  !usage || usage.used < FLAG_AFTER
    ? null
    : usage.rate > 90
      ? 'TOO_EASY'
      : usage.rate < 20
        ? 'CHECK_KEY'
        : null;

const words = (text: string) => new Set(keyOf(text).split(' '));
/** Small models often return an earlier question with a word or two changed. */
export function alike(a: string, b: string) {
  const x = words(a);
  const y = words(b);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared) >= 0.75;
}
