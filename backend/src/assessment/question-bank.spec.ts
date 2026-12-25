import axios from 'axios';
import { afterEach, beforeEach, vi } from 'vitest';
import { QuestionBankService } from './question-bank.service.js';

const reply = (content: unknown) => ({
  data: { message: { content: JSON.stringify(content) } },
});
const item = (text: string, extra = {}) => ({
  text,
  a: 'một',
  b: 'hai',
  c: 'ba',
  d: 'bốn',
  answer: 'b',
  ...extra,
});
function setup(existing: string[] = []) {
  const rows: any[] = [];
  const runs: any[] = [];
  const db: any = {
    $transaction: vi.fn((run) => run(db)),
    questionGeneration: {
      create: vi.fn(async ({ data }) => {
        runs.unshift({
          id: 'run' + runs.length,
          status: 'RUNNING',
          created: 0,
          disagreed: 0,
          duplicates: 0,
          invalid: 0,
          ...data,
        });
        return { ...runs[0] };
      }),
      update: vi.fn(async ({ where, data }) =>
        Object.assign(
          runs.find((r) => r.id === where.id),
          data,
        ),
      ),
      findFirst: vi.fn(async () => runs[0]),
    },
    testQuestion: {
      findMany: vi.fn(async () =>
        existing.map((text) => ({ text, skill: 'React' })),
      ),
      create: vi.fn(async ({ data }) => void rows.push(data)),
      count: vi.fn(async () => 0),
      updateMany: vi.fn(async () => ({ count: 1 })),
      groupBy: vi.fn(async () => [
        { skill: 'React', difficulty: 'EASY', _count: 2 },
        { skill: 'reactjs', difficulty: 'MEDIUM', _count: 10 },
      ]),
    },
    jobPost: { findUnique: vi.fn(async () => ({ id: 'job' })) },
    jobTest: { upsert: vi.fn(async ({ create }) => create) },
  };
  return { rows, db, bank: new QuestionBankService(db) };
}
/** Plays the model: topics, then batches, then an answer for each question. */
function model(batches: object[][], solve: (options: any) => string) {
  const seen: any[] = [];
  vi.spyOn(axios, 'post').mockImplementation(async (_url, body: any) => {
    const keys = Object.keys(body.format.properties);
    const user = JSON.parse(body.messages[1].content);
    if (keys.includes('topics')) return reply({ topics: ['một', 'hai'] });
    if (keys.includes('questions'))
      return reply({ questions: batches.shift() ?? [] });
    seen.push(user);
    return reply({ reason: 'x', answer: solve(user.options) });
  });
  return seen;
}
const finished = async (bank: QuestionBankService) => {
  await vi.waitFor(async () =>
    expect((await bank.progress()).generation!.status).not.toBe('RUNNING'),
  );
  await new Promise((r) => setTimeout(r));
  return (await bank.progress()).generation!;
};
const letterOf = (options: Record<string, string>, text: string) =>
  Object.keys(options).find((k) => options[k] === text)!;

beforeEach(() => {
  vi.restoreAllMocks();
});
afterEach(() => vi.restoreAllMocks());

describe('AI drafting', () => {
  it('tells the model that topics and questions are for IT recruitment', async () => {
    const { bank } = setup([]);
    model([[item('Câu hỏi thứ nhất về hook?')]], (o) => letterOf(o, 'hai'));
    await bank.generate(
      { skills: ['Testing'], count: 1, difficulty: 'EASY' },
      'hr',
    );
    await finished(bank);
    const sent = vi.mocked(axios.post).mock.calls.map(([, b]: any) => b);
    for (const part of ['topics', 'questions'])
      expect(
        sent.find((b) => part in b.format.properties).messages[0].content,
      ).toContain('ngành công nghệ thông tin');
  });

  it('drops bad questions, writes replacements and keeps everything a draft', async () => {
    const { rows, bank } = setup(['Câu cũ đã có sẵn trong ngân hàng?']);
    const seen = model(
      [
        [
          item('Câu hỏi thứ nhất về hook?'),
          item('Câu cũ đã có sẵn trong ngân hàng ?'),
        ],
        [
          item('Hai đáp án giống nhau thì sao?', { c: 'hai' }),
          item('只有中文的问题是什么呢？'),
        ],
        [
          item('English question without translation?'),
          item('Câu hỏi thứ hai về state?'),
        ],
        [item('Render lại khi nào vậy?')],
      ],
      (options) => letterOf(options, 'hai'),
    );
    await bank.generate(
      { skills: ['reactjs'], count: 3, difficulty: 'MIXED' },
      'hr',
    );
    await expect(
      bank.generate({ skills: ['React'], count: 3, difficulty: 'EASY' }, 'hr'),
    ).rejects.toThrow('AI đang tạo');
    expect(await finished(bank)).toMatchObject({
      status: 'DONE',
      created: 3,
      disagreed: 0,
      duplicates: 1,
    });
    for (const row of rows) {
      expect(row).toMatchObject({
        source: 'AI',
        skill: 'React',
        aiAgrees: true,
      });
      expect(row.status).toBeUndefined(); // the column default is DRAFT
      expect(row.options[row.correct]).toBe('hai');
    }
    // The second pass must never be told the key.
    for (const user of seen)
      expect(Object.keys(user).sort()).toEqual(['options', 'question']);
  });

  it('writes exactly the difficulties that are missing', async () => {
    const { rows, bank } = setup();
    let n = 0;
    const word = ['khoá', 'chỉ mục', 'giao dịch', 'phân trang', 'gom nhóm'];
    model(
      Array.from({ length: 12 }, () => [
        item(`Câu về ${word[n++ % 5]} số ${n} trong truy vấn?`),
        item(`Tại sao ${word[n++ % 5]} lại cần ${n} bước?`),
      ]),
      (o) => letterOf(o, 'hai'),
    );
    await bank.generate(
      {
        skills: ['SQL'],
        count: 1,
        difficulty: 'MIXED',
        levels: { EASY: 1, MEDIUM: 0, HARD: 2 },
      },
      'hr',
    );
    expect(await finished(bank)).toMatchObject({ target: 3, created: 3 });
    expect(rows.map((r) => r.difficulty).sort()).toEqual([
      'EASY',
      'HARD',
      'HARD',
    ]);
  });

  it('flags a question when the second pass disagrees or gives no answer', async () => {
    const { rows, bank } = setup();
    let n = 0;
    model(
      [[item('Câu hỏi thứ nhất về hook?'), item('Khi nào nên dùng memo?')]],
      (options) => (n++ ? 'Z' : letterOf(options, 'ba')),
    );
    await bank.generate(
      { skills: ['React'], count: 2, difficulty: 'EASY' },
      'hr',
    );
    expect((await finished(bank)).disagreed).toBe(2);
    expect(rows[0].aiAgrees).toBe(false);
    expect(rows[0].options[rows[0].aiAnswer]).toBe('ba');
    expect(rows[1]).toMatchObject({ aiAgrees: false, aiAnswer: null });
  });

  it('gives up instead of looping when the model only returns rubbish', async () => {
    const { rows, bank } = setup();
    model([], () => 'A');
    await bank.generate(
      { skills: ['React'], count: 6, difficulty: 'EASY' },
      'hr',
    );
    expect(await finished(bank)).toMatchObject({ status: 'DONE', created: 0 });
    expect(rows).toHaveLength(0);
  });

  it('uses the main model, and says so, when the drafting model is missing', async () => {
    const { bank } = setup();
    model([[item('Câu hỏi thứ nhất về hook?')]], (o) => letterOf(o, 'hai'));
    const answer = vi.mocked(axios.post).getMockImplementation()!;
    const used: string[] = [];
    vi.mocked(axios.post).mockImplementation(async (url, body: any) => {
      used.push(body.model);
      if (body.model === 'qwen3.5:9b')
        throw Object.assign(new Error('missing'), {
          isAxiosError: true,
          response: { status: 404 },
        });
      return answer(url, body);
    });
    await bank.generate(
      { skills: ['React'], count: 1, difficulty: 'EASY' },
      'hr',
    );
    expect(await finished(bank)).toMatchObject({
      status: 'DONE',
      created: 1,
      fallback: 'qwen2.5:3b',
    });
    expect(used.filter((m) => m === 'qwen3.5:9b')).toHaveLength(1);
  });

  it('reports an unreachable server and can be stopped', async () => {
    const { bank } = setup();
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('refused'));
    await bank.generate(
      { skills: ['React'], count: 6, difficulty: 'EASY' },
      'hr',
    );
    expect(await finished(bank)).toMatchObject({
      status: 'FAILED',
      errorCode: 'AI_UNAVAILABLE',
    });
    vi.spyOn(axios, 'post').mockImplementation(
      (_u, _b, config: any) =>
        new Promise((_, no) =>
          config.signal.addEventListener('abort', () => no(new Error('stop'))),
        ),
    );
    await bank.generate(
      { skills: ['React'], count: 6, difficulty: 'EASY' },
      'hr',
    );
    await vi.waitFor(() => expect(axios.post).toHaveBeenCalled());
    await bank.stop();
    expect((await finished(bank)).status).toBe('STOPPED');
  });
});

describe('approval and job tests', () => {
  const config = {
    enabled: true,
    questionCount: 12,
    durationMinutes: 30,
    openAfterDays: 1,
    closeAfterDays: 3,
    passPercent: 60,
    skills: ['reactjs'],
  };
  it('does not bulk-approve questions whose answer is in doubt', async () => {
    const { db, bank } = setup();
    db.testQuestion.count.mockResolvedValue(1);
    const seen = (id: string) => ({ id, updatedAt: '2026-12-25T07:00:00Z' });
    await expect(
      bank.approve([seen('a'), seen('b')], 'hr'),
    ).rejects.toMatchObject({
      status: 400,
    });
    expect(db.testQuestion.updateMany).not.toHaveBeenCalled();
    await expect(bank.approve([seen('a')], 'hr')).resolves.toEqual({
      approved: 1,
    });
  });
  it('turns a test on only with enough approved questions', async () => {
    const { db, bank } = setup();
    await expect(
      bank.saveJobTest('job', { ...config, questionCount: 13 }, 'hr'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      bank.saveJobTest('job', { ...config, openAfterDays: 4 }, 'hr'),
    ).rejects.toMatchObject({ status: 400 });
    expect(db.jobTest.upsert).not.toHaveBeenCalled();
    await expect(bank.saveJobTest('job', config, 'hr')).resolves.toMatchObject({
      approved: 12,
      test: { skills: ['React'] },
    });
  });
  const row = { skill: 'ReactJS', required: true, EASY: 2, MEDIUM: 8, HARD: 0 };
  it('checks the table of skills and difficulties before turning on', async () => {
    const { db, bank } = setup();
    db.jobPost.findUnique.mockResolvedValue({
      id: 'job',
      title: 'a',
      description: 'b',
      requirements: 'c',
      analysis: { sourceHash: 'read earlier' },
    });
    const save = (extra: object) =>
      bank.saveJobTest(
        'job',
        { ...config, questionCount: 10, blueprint: [row], ...extra },
        'hr',
      );
    // Enough React questions in total, but none that are hard.
    await expect(
      save({ blueprint: [{ ...row, MEDIUM: 7, HARD: 1 }] }),
    ).rejects.toThrow('React thiếu 1 câu khó');
    await expect(save({ questionCount: 11 })).rejects.toThrow('10 câu');
    await expect(
      save({
        questionCount: 20,
        blueprint: [row, { ...row, skill: 'react.js' }],
      }),
    ).rejects.toThrow('một dòng');
    await expect(
      save({
        blueprint: [row, { ...row, skill: 'SQL', EASY: 0, MEDIUM: 0 }],
      }),
    ).rejects.toThrow('ít nhất một câu');
    expect(db.jobTest.upsert).not.toHaveBeenCalled();
    // The hash of the text the analysis read: a later edit still shows.
    expect((await save({})).test).toMatchObject({
      skills: ['React'],
      blueprint: [{ ...row, skill: 'React' }],
      sourceHash: 'read earlier',
    });
  });
  it('does not lose the table of a test, and saves an old one without it', async () => {
    const { db, bank } = setup();
    // It can always be saved while off.
    await bank.saveJobTest(
      'job',
      { ...config, enabled: false, questionCount: 60 },
      'hr',
    );
    db.jobPost.findUnique.mockResolvedValue({
      id: 'job',
      test: { blueprint: [row] },
    });
    await expect(bank.saveJobTest('job', config, 'hr')).rejects.toMatchObject({
      status: 400,
    });
  });
});
