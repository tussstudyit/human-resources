import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AttemptService } from '../src/assessment/attempt.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RecruitmentService } from '../src/recruitment/recruitment.service.js';

// Needs a throw-away local database, because row locks cannot be faked:
// TEST_DATABASE_URL=postgresql://…@127.0.0.1:5432/…_test npm run test:e2e
const url = process.env.TEST_DATABASE_URL;
const safe =
  !!url &&
  ['127.0.0.1', 'localhost'].includes(new URL(url).hostname) &&
  new URL(url).pathname.endsWith('_test');

describe.skipIf(!safe)('taking a test', () => {
  let app: INestApplication;
  let db: PrismaService;
  let attempts: AttemptService;
  let hr: string;
  let jobId: string;
  const home = process.cwd();
  let folder: string;
  const http = () => request(app.getHttpServer());
  const MINUTE = 60_000;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.JWT_SECRET ||= 'e2e-only-secret';
    process.env.N8N_CV_WEBHOOK = 'http://127.0.0.1:9/none';
    folder = mkdtempSync(join(tmpdir(), 'assessment-'));
    mkdirSync(join(folder, 'uploads', 'cv'), { recursive: true });
    process.chdir(folder);
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    db = app.get(PrismaService);
    attempts = app.get(AttemptService);
    const user = await db.user.upsert({
      where: { email: 'hr@e2e.test' },
      update: {},
      create: {
        email: 'hr@e2e.test',
        password: 'x',
        fullName: 'HR thử nghiệm',
        role: Role.HR,
      },
    });
    hr =
      'Bearer ' +
      new JwtService().sign(
        { sub: user.id, email: user.email, role: user.role },
        { secret: process.env.JWT_SECRET, expiresIn: '1h' },
      );
  });
  afterAll(async () => {
    if (db) {
      await clean();
      await db.user.deleteMany({ where: { email: 'hr@e2e.test' } });
    }
    await app?.close();
    process.chdir(home);
    if (folder) rmSync(folder, { recursive: true, force: true });
  });
  async function clean() {
    await db.jobPost.deleteMany({ where: { title: 'E2E' } });
    await db.testQuestion.deleteMany({ where: { skill: 'E2E' } });
  }
  beforeEach(async () => {
    await clean();
    const job = await db.jobPost.create({
      data: {
        title: 'E2E',
        description: 'x',
        requirements: 'x',
        test: {
          create: { enabled: true, questionCount: 5, skills: ['E2E'] },
        },
      } as never,
    });
    jobId = job.id;
    await db.testQuestion.createMany({
      data: Array.from({ length: 12 }, (_, i) => ({
        text: 'Câu ' + i,
        textKey: 'e2e ' + i,
        options: ['dung', 'sai 1', 'sai 2'],
        correct: 0,
        skill: 'E2E',
        status: i < 10 ? 'APPROVED' : 'DRAFT',
      })),
    });
  });

  let n = 0;
  async function apply() {
    // Straight to the service: the route itself allows only a few per minute.
    const { id, trackingToken: token } = await app
      .get(RecruitmentService)
      .applyJob(
        {
          name: 'Ứng viên thử',
          email: `uv${++n}-${Date.now()}@e2e.test`,
          jobId,
        },
        { buffer: Buffer.from('%PDF-1.4 test') } as Express.Multer.File,
      );
    const attempt = await db.testAttempt.findFirst({
      where: { candidateId: id },
    });
    return {
      id,
      token,
      attempt: attempt!,
      call: (
        method: 'get' | 'post' | 'put',
        path = '',
        body?: object,
        session = '',
      ) =>
        http()
          [method](`/assessment/candidates/${id}/test${path}`)
          .set('X-Tracking-Token', token)
          .set('X-Test-Session', session)
          .send(body),
    };
  }
  const openNow = (id: string) =>
    http()
      .post(`/assessment/attempts/${id}/changes`)
      .set('Authorization', hr)
      .send({ action: 'OPEN_NOW', reason: 'Mở sớm để thử' })
      .expect(201);
  const rewind = (id: string, minutes: number) =>
    db.$executeRaw`UPDATE test_attempts SET "startedAt"="startedAt"-${minutes}*interval '1 minute', "expiresAt"="expiresAt"-${minutes}*interval '1 minute' WHERE id=${id}`;
  /** Fails if a reply reveals a key, a score or a session hash. */
  const secret = (body: unknown) =>
    expect(JSON.stringify(body)).not.toMatch(
      /correct|score|sessionHash|paper|skill|difficulty|aiAnswer/i,
    );

  it('schedules a test on applying and does not open it early', async () => {
    const { attempt, call, id, token } = await apply();
    expect(attempt).toMatchObject({ status: 'SCHEDULED', questionCount: 5 });
    expect(attempt.opensAt.getTime()).toBeGreaterThan(Date.now());
    const { body } = await call('get').expect(200);
    expect(body.test.state).toBe('WAITING');
    secret(body);
    await call('post', '/start').expect(403);
    expect(
      (await db.testAttempt.findUnique({ where: { id: attempt.id } }))!.paper,
    ).toBeNull();
    // Another candidate's link, or none, opens nothing.
    const other = await apply();
    await http()
      .get(`/assessment/candidates/${id}/test`)
      .set('X-Tracking-Token', other.token)
      .expect(401);
    await http().get(`/assessment/candidates/${id}/test`).expect(401);
    await http().get(`/assessment/candidates/${id}/attempts`).expect(401);
    await http()
      .get(`/assessment/candidates/${id}/attempts`)
      .set('Authorization', 'Bearer ' + token)
      .expect(401);
  });

  it('accepts the application when scheduling fails or the test is off', async () => {
    const real = attempts.schedule.bind(attempts);
    attempts.schedule = () => Promise.reject(new Error('down'));
    expect((await apply()).attempt).toBeNull();
    attempts.schedule = real;
    await db.jobTest.update({ where: { jobId }, data: { enabled: false } });
    const { call } = await apply();
    expect((await call('get').expect(200)).body).toEqual({ test: null });
  });

  it('runs a whole test, scores it and never reveals the key', async () => {
    const { attempt, call, id } = await apply();
    await openNow(attempt.id);
    const start = await call('post', '/start').expect(200);
    secret(start.body);
    expect(start.body.questions).toHaveLength(5);
    const { session } = start.body;
    for (const q of start.body.questions) {
      // Four right answers and one wrong; the first is corrected afterwards.
      const right = q.options.indexOf('dung');
      const pick = q.position === 4 ? (right + 1) % 3 : right;
      if (!q.position)
        await call('put', '/answers/0', { choice: (right + 1) % 3 }, session);
      const saved = await call(
        'put',
        '/answers/' + q.position,
        { choice: pick },
        session,
      ).expect(200);
      secret(saved.body);
    }
    await call('put', '/answers/5', { choice: 0 }, session).expect(400);
    await call('put', '/answers/0', { choice: 3 }, session).expect(400);
    await call('put', '/answers/0', { choice: 'x' }, session).expect(400);
    await call('put', '/answers/0', {}, session).expect(400);
    // HR changes the bank meanwhile: this paper is a copy.
    await db.testQuestion.updateMany({
      where: { skill: 'E2E' },
      data: { correct: 2, status: 'RETIRED' },
    });
    const done = await call('post', '/submit', {}, session).expect(200);
    secret(done.body);
    await call('post', '/submit', {}, session).expect(200);
    await call('put', '/answers/4', { choice: 0 }, session).expect(409);
    await call('post', '/start').expect(409);
    const view = await call('get').expect(200);
    secret(view.body);
    expect(view.body.test.state).toBe('SUBMITTED');
    const { body } = await http()
      .get(`/assessment/candidates/${id}/attempts`)
      .set('Authorization', hr)
      .expect(200);
    expect(body.attempts[0]).toMatchObject({
      score: 4,
      submitReason: 'CANDIDATE',
      changes: [{ action: 'OPEN_NOW', actor: 'HR thử nghiệm' }],
    });
    expect(body.attempts[0].sessionHash).toBeUndefined();
    // The CV score is untouched.
    expect(
      (await db.candidate.findUnique({ where: { id } }))!.matchScore,
    ).toBeNull();
  });

  it('starts one clock and one paper for simultaneous clicks', async () => {
    const { attempt, call } = await apply();
    await openNow(attempt.id);
    const replies = await Promise.all(
      Array.from({ length: 6 }, () => call('post', '/start').expect(200)),
    );
    const papers = replies.map((r) =>
      r.body.questions.map((q: { text: string }) => q.text).join(),
    );
    expect(new Set(papers).size).toBe(1);
    const row = await db.testAttempt.findUnique({ where: { id: attempt.id } });
    expect(row!.expiresAt!.getTime() - row!.startedAt!.getTime()).toBe(
      30 * MINUTE,
    );
    // Exactly one of the six windows may answer.
    const saves = await Promise.all(
      replies.map((r) =>
        call('put', '/answers/0', { choice: 1 }, r.body.session),
      ),
    );
    expect(saves.filter((s) => s.status === 200)).toHaveLength(1);
    expect(saves.find((s) => s.status === 409)!.body.code).toBe(
      'OTHER_SESSION',
    );
  });

  it('continues in a new window with the answers and the same deadline', async () => {
    const { attempt, call } = await apply();
    await openNow(attempt.id);
    const first = (await call('post', '/start')).body;
    await call('put', '/answers/2', { choice: 1 }, first.session).expect(200);
    await rewind(attempt.id, 10);
    const second = (await call('post', '/start').expect(200)).body;
    expect(second.questions[2].choice).toBe(1);
    expect(second.test.remainingMs).toBeLessThanOrEqual(20 * MINUTE);
    expect(second.test.remainingMs).toBeGreaterThan(19 * MINUTE);
    await call('put', '/answers/2', { choice: 0 }, first.session).expect(409);
    await call('post', '/submit', {}, first.session).expect(409);
    await call('put', '/answers/2', { choice: 0 }, second.session).expect(200);
  });

  it('refuses a late answer and submits by itself at the deadline', async () => {
    const { attempt, call } = await apply();
    await openNow(attempt.id);
    const { session, questions } = (await call('post', '/start')).body;
    await call(
      'put',
      '/answers/0',
      { choice: questions[0].options.indexOf('dung') },
      session,
    );
    await rewind(attempt.id, 31);
    const late = await call(
      'put',
      '/answers/1',
      { choice: questions[1].options.indexOf('dung') },
      session,
    ).expect(409);
    expect(late.body.code).toBe('TEST_CLOSED');
    const row = await db.testAttempt.findUnique({
      where: { id: attempt.id },
      include: { answers: true },
    });
    expect(row).toMatchObject({
      status: 'SUBMITTED',
      submitReason: 'TIMEOUT',
      score: 1,
    });
    expect(row!.submittedAt).toEqual(row!.expiresAt);
    expect(row!.answers).toHaveLength(1);
  });

  it('submits an abandoned test without any request from the browser', async () => {
    const { attempt, call } = await apply();
    await openNow(attempt.id);
    await call('post', '/start').expect(200);
    await rewind(attempt.id, 31);
    await attempts.submitExpired();
    expect(
      await db.testAttempt.findUnique({ where: { id: attempt.id } }),
    ).toMatchObject({ status: 'SUBMITTED', submitReason: 'TIMEOUT', score: 0 });
  });

  it('closes a missed test until HR extends it, and records every change', async () => {
    const { attempt, call, id } = await apply();
    await db.testAttempt.update({
      where: { id: attempt.id },
      data: { opensAt: new Date(0), closesAt: new Date(Date.now() - 1000) },
    });
    await call('post', '/start').expect(403);
    expect((await call('get')).body.test.state).toBe('MISSED');
    const change = (body: object) =>
      http()
        .post(`/assessment/attempts/${attempt.id}/changes`)
        .set('Authorization', hr)
        .send({ reason: 'Ứng viên bị ốm', ...body });
    await change({ action: 'EXTEND', reason: '   ' }).expect(400);
    await change({ action: 'EXTEND', closesAt: '2020-01-01' }).expect(400);
    const closesAt = new Date(Date.now() + 60 * MINUTE).toISOString();
    await change({ action: 'EXTEND', closesAt }).expect(201);
    const { session, test } = (await call('post', '/start').expect(200)).body;
    await change({ action: 'EXTEND', closesAt }).expect(409);
    await change({ action: 'ADD_TIME', minutes: 15 }).expect(201);
    const after = (await call('get')).body.test.remainingMs;
    expect(after - test.remainingMs).toBeGreaterThan(14 * MINUTE);
    await call('put', '/answers/0', { choice: 0 }, session).expect(200);
    // No second try while this one runs; one more after it, with a reason.
    const retake = () =>
      http()
        .post(`/assessment/candidates/${id}/attempts`)
        .set('Authorization', hr)
        .send({ reason: 'Mất điện khi đang thi' });
    await retake().expect(409);
    await call('post', '/submit', {}, session).expect(200);
    const both = await Promise.all([retake(), retake()]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await call('get')).body.test.state).toBe('OPEN');
    const { body } = await http()
      .get(`/assessment/candidates/${id}/attempts`)
      .set('Authorization', hr);
    expect(body.attempts.map((a: { number: number }) => a.number)).toEqual([
      2, 1,
    ]);
    expect(
      body.attempts[1].changes.map((c: { action: string }) => c.action),
    ).toEqual(['ADD_TIME', 'EXTEND']);
  });

  it('keeps the turn when the bank is too small to draw a paper', async () => {
    const { attempt, call } = await apply();
    await openNow(attempt.id);
    await db.testQuestion.updateMany({
      where: { skill: 'E2E', textKey: { not: 'e2e 0' } },
      data: { status: 'RETIRED' },
    });
    await call('post', '/start').expect(409);
    await db.testQuestion.updateMany({
      where: { skill: 'E2E' },
      data: { status: 'APPROVED' },
    });
    await call('post', '/start').expect(200);
  });

  it('takes a support request and lets HR waive the camera', async () => {
    const { attempt, call } = await apply();
    await call('post', '/support', { note: 'Máy tôi không có camera' }).expect(
      200,
    );
    expect((await call('get')).body.test).toMatchObject({
      supportRequested: true,
      cameraRequired: true,
    });
    await http()
      .post(`/assessment/attempts/${attempt.id}/changes`)
      .set('Authorization', hr)
      .send({ action: 'WAIVE_CAMERA', reason: 'Máy không có camera' })
      .expect(201);
    expect((await call('get')).body.test.cameraRequired).toBe(false);
  });
});
