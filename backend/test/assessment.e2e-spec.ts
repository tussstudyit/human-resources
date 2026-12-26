import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AttemptService } from '../src/assessment/attempt.service.js';
import { NoticeService } from '../src/assessment/notice.service.js';
import { vi } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { EvaluationService } from '../src/recruitment/evaluation.service.js';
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
    // Nobody answers the CV webhook here, so scoring fails and the invitation
    // follows, as it would after a good score.
    await vi.waitFor(async () =>
      expect(
        (await db.candidate.findUniqueOrThrow({ where: { id } })).aiStatus,
      ).toBe('FAILED'),
    );
    await attempts.inviteScored();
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
    await call('post', '/start', { consent: true }).expect(403);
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

  it('invites after the CV scoring, whatever its result, and counts from then', async () => {
    const { id } = await app
      .get(RecruitmentService)
      .applyJob(
        { name: 'Chờ chấm', email: `cho-${Date.now()}@e2e.test`, jobId },
        { buffer: Buffer.from('%PDF-1.4 test') } as Express.Multer.File,
      );
    const person = () => db.candidate.findUniqueOrThrow({ where: { id } });
    await vi.waitFor(async () =>
      expect((await person()).aiStatus).toBe('FAILED'),
    );
    const count = () => db.testAttempt.count({ where: { candidateId: id } });
    await db.candidate.update({
      where: { id },
      data: { aiStatus: 'PENDING', createdAt: new Date(Date.now() - 6e5) },
    });
    await attempts.inviteScored();
    expect(await count()).toBe(0);
    // Scored late: the days run from the invitation, not from the application.
    await db.candidate.update({
      where: { id },
      data: { aiStatus: 'DONE', matchScore: 3 },
    });
    const later = new Date(Date.now() + 5 * 1440 * MINUTE);
    await Promise.all([
      attempts.inviteScored(later),
      attempts.inviteScored(later),
    ]);
    expect(await count()).toBe(1);
    const attempt = await db.testAttempt.findFirstOrThrow({
      where: { candidateId: id },
    });
    expect(attempt.opensAt.getTime()).toBeGreaterThan(later.getTime());
    expect((await person()).awaitingTest).toBe(false);
  });

  it('accepts the application when the test is off, and never invites later by itself', async () => {
    await db.jobTest.update({ where: { jobId }, data: { enabled: false } });
    const { call } = await apply();
    await db.jobTest.update({ where: { jobId }, data: { enabled: true } });
    await attempts.inviteScored();
    expect((await call('get').expect(200)).body).toEqual({ test: null });
  });

  it('runs a whole test, scores it and never reveals the key', async () => {
    const { attempt, call, id } = await apply();
    await openNow(attempt.id);
    const start = await call('post', '/start', { consent: true }).expect(200);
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
    await call('post', '/start', { consent: true }).expect(409);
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
      changes: [
        { action: 'OPEN_NOW', actor: 'HR thử nghiệm' },
        { action: 'AUTO_CLOSE_ON', actor: 'Hệ thống' },
      ],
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
      Array.from({ length: 6 }, () =>
        call('post', '/start', { consent: true }).expect(200),
      ),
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
    const first = (await call('post', '/start', { consent: true })).body;
    await call('put', '/answers/2', { choice: 1 }, first.session).expect(200);
    await rewind(attempt.id, 10);
    const second = (await call('post', '/start', { consent: true }).expect(200))
      .body;
    expect(second.questions[2].choice).toBe(1);
    expect(second.test.remainingMs).toBeLessThanOrEqual(20 * MINUTE);
    expect(second.test.remainingMs).toBeGreaterThan(19 * MINUTE);
    await call('put', '/answers/2', { choice: 0 }, first.session).expect(409);
    await call('post', '/submit', {}, first.session).expect(409);
    await call('put', '/answers/2', { choice: 0 }, second.session).expect(200);
  });

  it('commits the timeout even when resuming returns a conflict', async () => {
    const { attempt, call } = await apply();
    await openNow(attempt.id);
    await call('post', '/start', { consent: true }).expect(200);
    await rewind(attempt.id, 31);
    await call('post', '/start', { consent: true }).expect(409);
    const saved = await db.testAttempt.findUniqueOrThrow({
      where: { id: attempt.id },
    });
    expect(saved).toMatchObject({
      status: 'SUBMITTED',
      submitReason: 'TIMEOUT',
      score: 0,
    });
    expect(saved.submittedAt).toEqual(saved.expiresAt);
  });

  it('refuses a late answer and submits by itself at the deadline', async () => {
    const { attempt, call } = await apply();
    await openNow(attempt.id);
    const { session, questions } = (
      await call('post', '/start', { consent: true })
    ).body;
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
    await call('post', '/start', { consent: true }).expect(200);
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
    await call('post', '/start', { consent: true }).expect(403);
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
    const { session, test } = (
      await call('post', '/start', { consent: true }).expect(200)
    ).body;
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
    ).toEqual(['ADD_TIME', 'EXTEND', 'AUTO_CLOSE_ON']);
  });

  it('keeps the turn when the bank is too small to draw a paper', async () => {
    const { attempt, call } = await apply();
    await openNow(attempt.id);
    await db.testQuestion.updateMany({
      where: { skill: 'E2E', textKey: { not: 'e2e 0' } },
      data: { status: 'RETIRED' },
    });
    await call('post', '/start', { consent: true }).expect(409);
    await db.testQuestion.updateMany({
      where: { skill: 'E2E' },
      data: { status: 'APPROVED' },
    });
    await call('post', '/start', { consent: true }).expect(200);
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

  const event = (n: number, type: string, ago: number, duration?: number) => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    type,
    ago,
    duration,
  });
  const jpeg = () =>
    Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 240, 1, 64]),
      Buffer.from([1, 1, 17, 0, 0xff, 0xda, 0, 2]),
      Buffer.alloc(300, 1),
      Buffer.from([0xff, 0xd9]),
    ]);
  async function sitting() {
    const person = await apply();
    await openNow(person.attempt.id);
    const { session } = (
      await person.call('post', '/start', { consent: true }).expect(200)
    ).body;
    const photo = (data: Buffer, reason = 'RANDOM', key = session) =>
      http()
        .post(`/assessment/candidates/${person.id}/test/photos`)
        .set('X-Tracking-Token', person.token)
        .set('X-Test-Session', key)
        .field('reason', reason)
        .field('ago', '0')
        .attach('photo', data, 'photo.jpg');
    const review = async () =>
      (
        await http()
          .get(`/assessment/candidates/${person.id}/attempts`)
          .set('Authorization', hr)
          .expect(200)
      ).body.attempts[0];
    return { ...person, session, photo, review };
  }

  it('does not start without consent', async () => {
    const { attempt, call } = await apply();
    await openNow(attempt.id);
    await call('post', '/start', {}).expect(400);
    await call('post', '/start', { consent: false }).expect(400);
  });

  it('stores each sign once, lets it grow and shows HR the reasons', async () => {
    const { call, session, review } = await sitting();
    const send = (events: object[]) =>
      call('post', '/events', { events }, session);
    // Opened, sent twice after a lost reply, then closed with its length.
    await send([event(1, 'TAB_HIDDEN', 5000)]).expect(200);
    await send([event(1, 'TAB_HIDDEN', 6000)]).expect(200);
    const last = await send([
      event(1, 'TAB_HIDDEN', 90000, 80000),
      event(2, 'COPY', 0),
    ]).expect(200);
    secret(last.body);
    expect(last.body.remainingMs).toBeGreaterThan(0);
    await send([event(1, 'TAB_HIDDEN', 9000, 10)]).expect(200);
    await send([event(3, 'LOOKED_AWAY', 0)]).expect(400);
    await send([event(3, 'COPY', -5)]).expect(400);
    await call('post', '/events', { events: [] }, 'wrong').expect(409);
    const attempt = await review();
    expect(
      attempt.events.map((e: { type: string; durationMs: number }) => [
        e.type,
        e.durationMs,
      ]),
    ).toEqual([
      ['TAB_HIDDEN', 80000],
      ['COPY', null],
    ]);
    expect(attempt.monitoring.level).toBe('CLOSE_REVIEW');
    expect(attempt.monitoring.reasons).toHaveLength(2);
    // A sign cannot be dated before the test began.
    expect(Date.parse(attempt.events[0].at)).toBeGreaterThanOrEqual(
      Date.parse(attempt.startedAt),
    );
    // Closing the window leaves one open; opening the test again ends it.
    await send([event(4, 'FOCUS_LOST', 3000)]).expect(200);
    await call('post', '/start', { consent: true }).expect(200);
    const again = (await review()).events;
    expect(
      again.find((e: { type: string }) => e.type === 'FOCUS_LOST').durationMs,
    ).toBeGreaterThanOrEqual(0);
    expect(
      again.find((e: { type: string }) => e.type === 'COPY').durationMs,
    ).toBeNull();
    // Signs never end or fail a test by themselves.
    expect(attempt.status).toBe('IN_PROGRESS');
  });

  it('notes a long silence of the monitoring, also at the deadline', async () => {
    const { attempt, call, session, review } = await sitting();
    await db.$executeRaw`UPDATE test_attempts SET "lastSeenAt"=now() at time zone 'utc' - interval '100 seconds' WHERE id=${attempt.id}`;
    await call('put', '/answers/0', { choice: 0 }, session).expect(200);
    await call('post', '/events', { events: [] }, session).expect(200);
    const [silence] = (await review()).events;
    expect(silence.type).toBe('SIGNAL_LOST');
    expect(Math.round(silence.durationMs / 1000)).toBe(100);
    await rewind(attempt.id, 31);
    await db.$executeRaw`UPDATE test_attempts SET "lastSeenAt"="startedAt" WHERE id=${attempt.id}`;
    await attempts.submitExpired();
    // Moved back in time, so it is no longer the latest one in the list.
    expect((await review()).events).toContainEqual(
      expect.objectContaining({
        type: 'SIGNAL_LOST',
        durationMs: 30 * MINUTE,
      }),
    );
  });

  it('keeps a limited number of real JPEGs, for HR only, until the candidate is deleted', async () => {
    const { id, attempt, call, session, photo, review } = await sitting();
    await photo(jpeg(), 'START').expect(200, { saved: true });
    await photo(Buffer.from('<svg onload=alert(1)>'.repeat(30))).expect(400);
    await photo(Buffer.alloc(300 * 1024, 1)).expect(413);
    await photo(jpeg(), 'SELFIE').expect(400);
    await photo(jpeg(), 'RANDOM', 'wrong').expect(409);
    const all = await Promise.all(
      Array.from({ length: 45 }, () => photo(jpeg())),
    );
    expect(all.filter((r) => r.body.saved)).toHaveLength(39);
    const { photos } = await review();
    expect(photos).toHaveLength(40);
    const files = join(folder, 'uploads', 'tests', attempt.id);
    expect(readdirSync(files)).toHaveLength(40);
    const path = `/assessment/attempts/${attempt.id}/photos/${photos[0].id}`;
    await http().get(path).expect(401);
    const res = await http().get(path).set('Authorization', hr).expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toContain('no-store');
    const other = await sitting();
    await http()
      .get(`/assessment/attempts/${other.attempt.id}/photos/${photos[0].id}`)
      .set('Authorization', hr)
      .expect(404);
    await call('post', '/submit', {}, session).expect(200);
    await photo(jpeg()).expect(409);
    await db.candidate.update({ where: { id }, data: { aiStatus: 'DONE' } });
    await app.get(RecruitmentService).deleteCandidate(id);
    expect(existsSync(files)).toBe(false);
    expect(await db.testPhoto.count({ where: { attemptId: attempt.id } })).toBe(
      0,
    );
  });

  it('dates an answer that waited for the network when it was chosen', async () => {
    const { attempt, call, session } = await sitting();
    await rewind(attempt.id, 5);
    await call(
      'put',
      '/answers/0',
      { choice: 0, ago: 2 * MINUTE },
      session,
    ).expect(200);
    const [answer] = await db.testAnswer.findMany({
      where: { attemptId: attempt.id },
    });
    expect(Date.now() - answer.firstAt.getTime()).toBeGreaterThanOrEqual(
      2 * MINUTE,
    );
  });

  it('deletes photos 30 days after the test and says so', async () => {
    const { attempt, call, session, photo, review } = await sitting();
    await photo(jpeg(), 'START').expect(200);
    await call('post', '/submit', {}, session).expect(200);
    const files = join(folder, 'uploads', 'tests', attempt.id);
    const inDays = (days: number) =>
      new Date(Date.now() + days * 1440 * MINUTE);
    await attempts.removeOldPhotos(inDays(29));
    expect(existsSync(files)).toBe(true);
    await attempts.removeOldPhotos(inDays(31));
    expect(existsSync(files)).toBe(false);
    const after = await review();
    expect(after.photos).toEqual([]);
    expect(after.photosRemovedAt).not.toBeNull();
    // Deleted on purpose: that must not look like a camera that never worked.
    expect(JSON.stringify(after.monitoring)).not.toContain(
      'Không nhận được ảnh',
    );
    expect(after.score).toBe(0);
  });

  describe('question library', () => {
    const as = (
      method: 'get' | 'put' | 'post' | 'patch',
      path: string,
      body?: object,
    ) =>
      http()
        [method]('/assessment/' + path)
        .set('Authorization', hr)
        .send(body);
    const config = {
      enabled: true,
      questionCount: 5,
      durationMinutes: 30,
      openAfterDays: 1,
      closeAfterDays: 3,
      skills: [],
      blueprint: [
        { skill: 'e2e', required: true, EASY: 1, MEDIUM: 3, HARD: 1 },
      ],
    };
    const levels = (easy: number, hard: number) =>
      Promise.all(
        [
          {
            keys: Array.from({ length: easy }, (_, i) => i),
            difficulty: 'EASY',
          },
          {
            keys: Array.from({ length: hard }, (_, i) => 9 - i),
            difficulty: 'HARD',
          },
        ].map(({ keys, difficulty }) =>
          db.testQuestion.updateMany({
            where: { textKey: { in: keys.map((i) => 'e2e ' + i) } },
            data: { difficulty },
          }),
        ),
      );
    const row = async () =>
      (await as('get', 'jobs').expect(200)).body.find(
        (j: { id: string }) => j.id === jobId,
      );

    it('turns on only when every part is there and gives everyone the same shape', async () => {
      const refused = await as('put', `jobs/${jobId}/test`, config).expect(400);
      expect(refused.body.message).toContain('thiếu 1 câu dễ');
      expect((await row()).test.blueprint).toBeNull();
      await levels(3, 2);
      await as('put', `jobs/${jobId}/test`, config).expect(200);
      const shapes: string[] = [];
      for (let i = 0; i < 4; i++) {
        const { attempt, call } = await apply();
        await openNow(attempt.id);
        await call('post', '/start', { consent: true }).expect(200);
        const { paper } = await db.testAttempt.findUniqueOrThrow({
          where: { id: attempt.id },
        });
        shapes.push(
          (paper as { difficulty: string }[])
            .map((q) => q.difficulty)
            .sort()
            .join(),
        );
      }
      expect(new Set(shapes)).toEqual(
        new Set(['EASY,HARD,MEDIUM,MEDIUM,MEDIUM']),
      );
      // Later settings do not reach a test that was already given out.
      const { attempt, call } = await apply();
      await openNow(attempt.id);
      await as('put', `jobs/${jobId}/test`, {
        ...config,
        blueprint: [{ ...config.blueprint[0], EASY: 2, HARD: 0 }],
      }).expect(200);
      await call('post', '/start', { consent: true }).expect(200);
      expect(
        (
          (await db.testAttempt.findUniqueOrThrow({
            where: { id: attempt.id },
          }))!.paper as { difficulty: string }[]
        ).filter((q) => q.difficulty === 'HARD'),
      ).toHaveLength(1);
    });

    it('notices an edited post without touching the test', async () => {
      await levels(3, 2);
      await as('put', `jobs/${jobId}/test`, config).expect(200);
      expect((await row()).test.outdated).toBe(false);
      await db.jobPost.update({
        where: { id: jobId },
        data: { requirements: 'Kafka' },
      });
      const after = await row();
      expect(after.test).toMatchObject({ outdated: true, enabled: true });
      expect(after.test.blueprint).toHaveLength(1);
    });

    it('counts uses and right answers, blanks as wrong', async () => {
      for (const right of [true, false]) {
        const { attempt, call } = await apply();
        await openNow(attempt.id);
        const { session, questions } = (
          await call('post', '/start', { consent: true }).expect(200)
        ).body;
        if (right)
          for (const q of questions)
            await call(
              'put',
              '/answers/' + q.position,
              { choice: q.options.indexOf('dung') },
              session,
            ).expect(200);
        await call('post', '/submit', {}, session).expect(200);
      }
      const { body } = await as(
        'get',
        'questions?skill=E2E&status=APPROVED&difficulty=MEDIUM',
      ).expect(200);
      const used = body.items.filter((q: { used: number }) => q.used);
      expect(
        used.reduce((n: number, q: { used: number }) => n + q.used, 0),
      ).toBe(10);
      expect(
        used.reduce(
          (n: number, q: { used: number; correctRate: number }) =>
            n + (q.used * q.correctRate) / 100,
          0,
        ),
      ).toBe(5);
    });

    type Seen = { id: string; updatedAt: string };
    const listed = async (status: string): Promise<Seen[]> =>
      (
        await as('get', `questions?status=${status}&skill=E2E`).expect(200)
      ).body.items.map(({ id, updatedAt }: Seen) => ({ id, updatedAt }));
    const approve = (questions: Seen[]) =>
      as('post', 'questions/approve', { questions });

    it('approves only what HR saw, all of it or nothing', async () => {
      const page = await listed('DRAFT');
      expect(page).toHaveLength(2);
      const drafts = () =>
        db.testQuestion.count({ where: { skill: 'E2E', status: 'DRAFT' } });
      // Someone else edits one of them while the page is open.
      await as('patch', 'questions/' + page[0].id, {
        text: 'Nội dung vừa được sửa lại',
        options: ['x', 'y'],
        correct: 1,
        skill: 'E2E',
        difficulty: 'EASY',
      }).expect(200);
      await approve(page).expect(409);
      expect(await drafts()).toBe(2);
      const again = await listed('DRAFT');
      const other = again.filter((q) => q.id === page[1].id);
      await as('post', `questions/${page[1].id}/retire`).expect(201);
      await approve(again).expect(409);
      await approve(other).expect(409);
      await approve(again.filter((q) => q.id === page[0].id)).expect(201, {
        approved: 1,
      });
      await as('post', 'questions/approve', { ids: [page[0].id] }).expect(400);
    });

    it('does not approve an edit that was saved while the list was read', async () => {
      let page: Seen[] = [];
      await db.$transaction(async (tx) => {
        const { id } = await tx.testQuestion.findFirstOrThrow({
          where: { skill: 'E2E', status: 'DRAFT' },
        });
        await tx.testQuestion.update({ where: { id }, data: { correct: 2 } });
        page = await listed('DRAFT');
      });
      await approve(page).expect(409);
    });

    it('keeps doubtful answers one by one after they were retired', async () => {
      await db.testQuestion.updateMany({
        where: { skill: 'E2E', status: 'DRAFT' },
        data: { status: 'RETIRED', aiAgrees: false },
      });
      const page = await listed('RETIRED');
      expect(page).toHaveLength(2);
      await approve(page).expect(400);
      await approve(page.slice(0, 1)).expect(201);
    });

    it('is closed to everyone but HR and managers', async () => {
      const sign = (role: Role) =>
        'Bearer ' +
        new JwtService().sign(
          { sub: 'someone', email: 'x@e2e.test', role },
          { secret: process.env.JWT_SECRET, expiresIn: '1h' },
        );
      const body = {
        skills: [{ skill: 'A', required: true }],
        count: 5,
        level: 'JUNIOR',
      };
      const propose = () => http().post('/assessment/blueprint').send(body);
      await propose().expect(401);
      const employee = await propose().set(
        'Authorization',
        sign(Role.EMPLOYEE),
      );
      expect([401, 403]).toContain(employee.status);
      await propose().set('Authorization', hr).expect(200);
      await http().post(`/assessment/jobs/${jobId}/analysis`).expect(401);
      await http().get('/assessment/jobs').expect(401);
    });
  });

  describe('results and decisions', () => {
    let n8n: Server;
    let sent: { path: string; body: any }[];
    let base: string;
    const sign = (role: Role) =>
      'Bearer ' +
      new JwtService().sign(
        { sub: roles.get(role)!, email: `${role}@e2e.test`, role },
        { secret: process.env.JWT_SECRET, expiresIn: '1h' },
      );
    const roles = new Map<Role, string>();
    beforeAll(async () => {
      for (const role of [Role.MANAGER, Role.EMPLOYEE])
        roles.set(
          role,
          (
            await db.user.upsert({
              where: { email: `${role}@e2e.test` },
              update: {},
              create: {
                email: `${role}@e2e.test`,
                password: 'x',
                fullName: role,
                role,
              },
            })
          ).id,
        );
      n8n = createServer((req, res) => {
        let body = '';
        req.on('data', (d) => (body += d));
        req.on('end', () => {
          sent.push({ path: req.url!, body: JSON.parse(body) });
          res.writeHead(202).end('{}');
        });
      });
      await new Promise<void>((done) => n8n.listen(0, '127.0.0.1', done));
      base = `http://127.0.0.1:${(n8n.address() as AddressInfo).port}`;
    });
    afterAll(async () => {
      delete process.env.N8N_SCHEDULE_WEBHOOK;
      delete process.env.N8N_REJECTION_WEBHOOK;
      await new Promise((done) => n8n.close(done));
      await db.user.deleteMany({
        where: { email: { in: ['MANAGER@e2e.test', 'EMPLOYEE@e2e.test'] } },
      });
    });
    beforeEach(() => {
      sent = [];
      process.env.N8N_SCHEDULE_WEBHOOK = base + '/interview';
      process.env.N8N_REJECTION_WEBHOOK = base + '/rejection';
    });
    /** Takes the test with this many right answers; photo keeps it clean. */
    async function finished(right: number, clean = true) {
      const person = await sitting();
      const { paper } = await db.testAttempt.findUniqueOrThrow({
        where: { id: person.attempt.id },
      });
      await db.testAttempt.update({
        where: { id: person.attempt.id },
        data: { startedAt: new Date(Date.now() - 10 * MINUTE) },
      });
      for (const [i, q] of (paper as { correct: number }[]).entries())
        await person
          .call(
            'put',
            '/answers/' + i,
            {
              choice: i < right ? q.correct : (q.correct + 1) % 3,
              ago: (5 - i) * 20_000,
            },
            person.session,
          )
          .expect(200);
      if (clean) await person.photo(jpeg()).expect(200);
      await person.call('post', '/submit', {}, person.session).expect(200);
      return person;
    }
    const row = async (id: string) =>
      (
        await http()
          .get('/assessment/results')
          .set('Authorization', hr)
          .expect(200)
      ).body.find((r: { candidateId: string }) => r.candidateId === id);
    const overview = async () =>
      (
        await http()
          .get('/assessment/overview')
          .set('Authorization', hr)
          .expect(200)
      ).body;
    const act = (attemptId: string, path: string, body: object, who = hr) =>
      http()
        .post(`/assessment/attempts/${attemptId}/${path}`)
        .set('Authorization', who)
        .send(body);
    const slot = (day: number) => ({
      start: new Date(Date.now() + day * 1440 * MINUTE).toISOString(),
      interviewer: 'nguoi-pv@e2e.test',
      interviewType: 'ONLINE',
    });

    it('sorts, counts with the same rows and sends nothing by itself', async () => {
      const passed = await finished(3);
      const warned = await finished(5, false);
      const failed = await finished(2);
      const waiting = await apply();
      expect(await row(passed.id)).toMatchObject({
        group: 'PASSED',
        todo: 'INTERVIEW',
        score: 3,
        needed: 3,
        skillScores: [{ skill: 'E2E', correct: 3, total: 5 }],
      });
      expect(await row(warned.id)).toMatchObject({
        group: 'REVIEW',
        todo: 'REVIEW',
      });
      expect(await row(failed.id)).toMatchObject({
        group: 'FAILED',
        todo: 'CONFIRM',
      });
      expect(await row(waiting.id)).toMatchObject({
        group: 'UNFINISHED',
        state: 'WAITING',
      });
      const all = (
        await http().get('/assessment/results').set('Authorization', hr)
      ).body;
      const { todo, steps, tabs } = await overview();
      const count = (kind: string) =>
        all.filter((r: { todo: string }) => r.todo === kind).length;
      expect(todo).toMatchObject({
        review: count('REVIEW'),
        interview: count('INTERVIEW'),
        confirm: count('CONFIRM'),
      });
      expect(tabs.results).toBe(all.length);
      expect(steps).toMatchObject({ invited: 0, submitted: 3, passed: 2 });
      expect(sent).toEqual([]);
    });

    it('keeps counting a step that was passed when HR gives another test', async () => {
      const { id, attempt } = await finished(3);
      await db.testNotice.create({
        data: {
          attemptId: attempt.id,
          kind: 'OPENED',
          forAt: attempt.opensAt,
          status: 'SENT',
        },
      });
      const reached = { invited: 1, submitted: 1, passed: 1 };
      expect((await overview()).steps).toMatchObject(reached);
      await http()
        .post(`/assessment/candidates/${id}/attempts`)
        .set('Authorization', hr)
        .send({ reason: 'Cho thi lại' })
        .expect(201);
      expect((await overview()).steps).toMatchObject(reached);
    });

    it('keeps the pass score of a test that was given out', async () => {
      const { id } = await finished(3);
      await db.jobTest.update({
        where: { jobId },
        data: { passPercent: 100 },
      });
      expect(await row(id)).toMatchObject({ group: 'PASSED', needed: 3 });
      expect(await row((await finished(3)).id)).toMatchObject({
        group: 'FAILED',
        needed: 5,
      });
    });

    it('invites to an interview with one request, also when the CV had no score', async () => {
      const { id, attempt } = await finished(5);
      // A manager cannot stand in for the approval of HR.
      await act(attempt.id, 'interview', slot(3), sign(Role.MANAGER)).expect(
        403,
      );
      expect(sent).toEqual([]);
      const both = await Promise.all([
        act(attempt.id, 'interview', slot(3)),
        act(attempt.id, 'interview', slot(3)),
      ]);
      expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(sent).toHaveLength(1);
      expect(sent[0].path).toBe('/interview');
      const { evaluationId, attemptId } = sent[0].body;
      expect(await row(id)).toMatchObject({ group: 'PASSED', todo: null });
      const flow = (path: string, body: object) =>
        http()
          .post(`/recruitment/evaluations/${evaluationId}/${path}`)
          .set('x-api-key', process.env.N8N_API_KEY!)
          .send(body)
          .expect(201);
      const claim = await flow('delivery/claim', {
        action: 'INTERVIEW',
        attemptId,
      });
      expect(claim.body.claimed).toBe(true);
      await flow('delivery', {
        attemptId,
        action: 'INTERVIEW',
        status: 'SENT',
        metadata: { time: slot(3).start },
      });
      expect(await row(id)).toMatchObject({ group: 'INTERVIEW', todo: null });
      await act(attempt.id, 'decision', {
        decision: 'NOT_PASSED',
        reason: 'Đổi ý sau khi hẹn',
      }).expect(409);
      const approval = await db.evaluationEvent.findFirstOrThrow({
        where: { evaluationId, type: 'HR_APPROVED' },
      });
      expect(approval.data).toMatchObject({ basis: 'TEST' });
    });

    it('holds a low score with warnings for review without sending mail', async () => {
      const { id } = await finished(1, false);
      expect(await row(id)).toMatchObject({
        group: 'REVIEW',
        todo: 'REVIEW',
        decision: null,
      });
      await http()
        .post('/recruitment/candidates/' + id + '/reject')
        .set('Authorization', hr)
        .expect(409);
      expect(sent).toEqual([]);
    });

    describe('turning down someone who never took the test', () => {
      const reject = (id: string) =>
        http()
          .post(`/recruitment/candidates/${id}/reject`)
          .set('Authorization', hr);
      const approveCv = async (id: string) => {
        const user = await db.user.findUniqueOrThrow({
          where: { email: 'hr@e2e.test' },
        });
        await app.get(EvaluationService).approveForTest(id, user);
      };
      const missed = async () => {
        const person = await apply();
        await approveCv(person.id);
        await db.testAttempt.update({
          where: { id: person.attempt.id },
          data: {
            opensAt: new Date(Date.now() - 2 * 1440 * MINUTE),
            closesAt: new Date(Date.now() - MINUTE),
          },
        });
        return person;
      };

      it('mails a candidate whose test closed unused, once', async () => {
        const { id } = await missed();
        expect(await row(id)).toMatchObject({ state: 'MISSED' });
        const replies = await Promise.all([reject(id), reject(id)]);
        expect(replies.map((r) => r.status).sort()).toEqual([201, 409]);
        expect(sent.map((s) => s.path)).toEqual(['/rejection']);
      });

      it('mails a candidate who waits for the invitation, and never invites after that', async () => {
        const { id } = await apply();
        await approveCv(id);
        await db.testAttempt.deleteMany({ where: { candidateId: id } });
        await db.candidate.update({
          where: { id },
          data: { awaitingTest: true },
        });
        await reject(id).expect(201);
        await attempts.inviteScored();
        expect(sent.map((s) => s.path)).toEqual(['/rejection']);
        expect(await db.testAttempt.count({ where: { candidateId: id } })).toBe(
          0,
        );
      });

      const manual = (id: string) =>
        http()
          .post(`/assessment/candidates/${id}/attempts`)
          .set('Authorization', hr)
          .send({ reason: 'Màn hình cũ của HR' });
      const extend = (attemptId: string) =>
        act(attemptId, 'changes', {
          action: 'EXTEND',
          reason: 'Màn hình cũ của HR',
          closesAt: new Date(Date.now() + 1440 * MINUTE).toISOString(),
        });

      it('gives no new chance while the rejection is on its way', async () => {
        const { id, attempt } = await missed();
        await reject(id).expect(201);
        await extend(attempt.id).expect(409);
        const other = await apply();
        await approveCv(other.id);
        await db.testAttempt.deleteMany({ where: { candidateId: other.id } });
        await db.candidate.update({
          where: { id: other.id },
          data: { awaitingTest: true },
        });
        await reject(other.id).expect(201);
        await manual(other.id).expect(409);
        expect(
          await db.testAttempt.count({ where: { candidateId: other.id } }),
        ).toBe(0);
      });

      it('gives no new chance after the rejection, and an old link starts nothing', async () => {
        const { id, attempt, call } = await missed();
        await db.candidate.update({
          where: { id },
          data: { parsedSkillsJson: { rejection: { status: 'REJECTED' } } },
        });
        await extend(attempt.id).expect(409);
        await db.testAttempt.update({
          where: { id: attempt.id },
          data: { closesAt: new Date(Date.now() + 1440 * MINUTE) },
        });
        await call('post', '/start', { consent: true }).expect(403);
        await db.testAttempt.deleteMany({ where: { candidateId: id } });
        await manual(id).expect(409);
      });

      it('gives no new chance to someone kept for later, also after an interview', async () => {
        const { id, attempt, call } = await missed();
        await db.candidate.update({
          where: { id },
          data: {
            parsedSkillsJson: {
              interviewSchedule: {
                status: 'SCHEDULED',
                time: new Date(Date.now() - 3 * 60 * MINUTE).toISOString(),
              },
              talentPool: { tier: 'RETAINED_TALENT_POOL', status: 'ARCHIVED' },
            },
          },
        });
        await extend(attempt.id).expect(409);
        await db.testAttempt.update({
          where: { id: attempt.id },
          data: { closesAt: new Date(Date.now() + 1440 * MINUTE) },
        });
        await call('post', '/start', { consent: true }).expect(403);
        await db.testAttempt.deleteMany({ where: { candidateId: id } });
        await manual(id).expect(409);
      });

      it('waits while the test can still be taken or is running', async () => {
        const { id, attempt, call } = await apply();
        await approveCv(id);
        await reject(id).expect(409);
        await openNow(attempt.id);
        await reject(id).expect(409);
        await call('post', '/start', { consent: true }).expect(200);
        await reject(id).expect(409);
        expect(sent).toEqual([]);
      });

      it('goes by the newest test only', async () => {
        const { id } = await missed();
        await db.testAttempt.create({
          data: {
            candidateId: id,
            number: 2,
            opensAt: new Date(),
            closesAt: new Date(Date.now() + 1440 * MINUTE),
            durationMinutes: 10,
            questionCount: 5,
            skills: ['E2E'],
            passPercent: 60,
          },
        });
        await reject(id).expect(409);
        expect(sent).toEqual([]);
      });
    });

    it('needs HR to accept warnings first and records who did', async () => {
      const { id, attempt, review } = await finished(4, false);
      await act(attempt.id, 'interview', slot(4)).expect(409);
      await act(attempt.id, 'decision', { decision: 'INVITE_ANYWAY' }).expect(
        409,
      );
      // Against the score needs a reason.
      await act(attempt.id, 'decision', { decision: 'NOT_PASSED' }).expect(400);
      await act(attempt.id, 'decision', { decision: 'ACCEPTED' }).expect(200);
      expect(await row(id)).toMatchObject({
        group: 'PASSED',
        todo: 'INTERVIEW',
        decision: 'ACCEPTED',
      });
      const { changes } = await review();
      expect(changes[0]).toMatchObject({
        action: 'ACCEPTED',
        actor: 'HR thử nghiệm',
      });
      expect(Date.parse(changes[0].createdAt)).toBeGreaterThan(0);
      expect(sent).toEqual([]);
    });

    it('mails a failed candidate only after HR confirms', async () => {
      const { id, attempt } = await finished(1);
      await act(attempt.id, 'decision', { decision: 'ACCEPTED' }).expect(409);
      await act(attempt.id, 'interview', slot(5)).expect(409);
      const body = { decision: 'NOT_PASSED', notify: true };
      await act(attempt.id, 'decision', body, sign(Role.MANAGER)).expect(403);
      expect(await row(id)).toMatchObject({ decision: null, todo: 'CONFIRM' });
      expect(sent).toEqual([]);
      const { body: done } = await act(attempt.id, 'decision', body).expect(
        200,
      );
      expect(done.mail.success).toBe(true);
      expect(sent).toHaveLength(1);
      expect(sent[0].path).toBe('/rejection');
      expect(await row(id)).toMatchObject({
        group: 'FAILED',
        decision: 'NOT_PASSED',
        todo: null,
        mail: { kind: 'RESULT', status: 'PENDING' },
      });
    });

    it('keeps the decision when the mail cannot be sent, and can invite anyway', async () => {
      delete process.env.N8N_REJECTION_WEBHOOK;
      const { id, attempt } = await finished(1);
      const { body } = await act(attempt.id, 'decision', {
        decision: 'NOT_PASSED',
        notify: true,
      }).expect(200);
      expect(body).toMatchObject({ decided: true, mail: { success: false } });
      expect((await row(id)).decision).toBe('NOT_PASSED');
      await act(attempt.id, 'decision', {
        decision: 'INVITE_ANYWAY',
        reason: 'Có kinh nghiệm phù hợp',
      }).expect(200);
      expect(await row(id)).toMatchObject({
        group: 'PASSED',
        todo: 'INTERVIEW',
      });
      await act(attempt.id, 'interview', slot(6)).expect(200);
      expect(sent.map((s) => s.path)).toEqual(['/interview']);
    });

    it('reminds an open test, not twice in a row', async () => {
      const { attempt } = await apply();
      await act(attempt.id, 'remind', {}).expect(409);
      await openNow(attempt.id);
      await act(attempt.id, 'remind', {}).expect(201);
      await act(attempt.id, 'remind', {}).expect(409);
      expect(
        await db.testNotice.findMany({ where: { attemptId: attempt.id } }),
      ).toMatchObject([{ kind: 'REMINDER', status: 'WAITING' }]);
    });

    it('streams the stored CV to HR without a file name in the headers', async () => {
      const { id } = await apply();
      const cv = (who?: string) => {
        const get = http().get(`/recruitment/candidates/${id}/cv`);
        return who ? get.set('Authorization', who) : get;
      };
      const file = await cv(hr).buffer().expect(200);
      expect(file.body.toString()).toBe('%PDF-1.4 test');
      expect(file.headers['content-type']).toBe('application/pdf');
      // A name there makes IDM take the file away from the page.
      expect(file.headers['content-disposition']).toBeUndefined();
      await cv().expect(401);
      await cv(sign(Role.EMPLOYEE)).expect(401);
      const { cvUrl } = await db.candidate.findUniqueOrThrow({ where: { id } });
      for (const invalid of [
        '../' + cvUrl,
        'folder\\' + cvUrl,
        '..',
        cvUrl + ':stream.pdf',
      ]) {
        await db.candidate.update({ where: { id }, data: { cvUrl: invalid } });
        await cv(hr).expect(404);
      }
      await db.candidate.update({ where: { id }, data: { cvUrl } });
    });

    it('is for HR and managers only', async () => {
      for (const path of ['overview', 'results', 'jobs', 'questions']) {
        const get = () => http().get('/assessment/' + path);
        await get().expect(401);
        await get().set('Authorization', sign(Role.EMPLOYEE)).expect(403);
        await get().set('Authorization', sign(Role.MANAGER)).expect(200);
      }
      const { attempt } = await apply();
      for (const path of ['decision', 'interview', 'remind'])
        await act(attempt.id, path, {}, sign(Role.EMPLOYEE)).expect(403);
    });
  });

  describe('mails', () => {
    const API_KEY = 'e2e-n8n-key';
    let n8n: Server;
    let status: number;
    let received: { noticeId: string; token: string; key: unknown }[];
    let notices: NoticeService;
    beforeAll(async () => {
      n8n = createServer((req, res) => {
        let body = '';
        req.on('data', (d) => (body += d));
        req.on('end', () => {
          received.push({ ...JSON.parse(body), key: req.headers['x-api-key'] });
          res.writeHead(status).end('{}');
        });
      });
      await new Promise<void>((done) => n8n.listen(0, '127.0.0.1', done));
      notices = app.get(NoticeService);
    });
    afterAll(() => new Promise((done) => n8n.close(done)));
    beforeEach(() => {
      status = 202;
      received = [];
      process.env.N8N_API_KEY = API_KEY;
      process.env.FRONTEND_URL = 'https://web.e2e.test/';
      process.env.N8N_TEST_INVITATION_WEBHOOK = `http://127.0.0.1:${(n8n.address() as AddressInfo).port}/webhook/test-invitation`;
    });
    afterEach(() => {
      delete process.env.N8N_TEST_INVITATION_WEBHOOK;
    });
    const minutes = (n: number) => new Date(Date.now() + n * MINUTE);
    const list = (attemptId: string) =>
      db.testNotice.findMany({
        where: { attemptId },
        orderBy: { createdAt: 'asc' },
      });
    const workflow = (path: string, body: object, key = API_KEY) =>
      http()
        .post('/assessment/notices/' + path)
        .set('x-api-key', key)
        .send(body);

    it('claims once, sends one mail and records the result', async () => {
      const { id, token: tracking, attempt } = await apply();
      await Promise.all([notices.sweep(), notices.sweep()]);
      await notices.sweep();
      expect(received).toHaveLength(1);
      const { noticeId, token, key } = received[0];
      expect(key).toBe(API_KEY);
      await workflow(noticeId + '/claim', { token }, 'wrong').expect(401);
      await workflow(noticeId + '/claim', { token: 'not-the-token' }).expect(
        200,
        { claimed: false },
      );
      await workflow(noticeId + '/result', { token, status: 'SENT' }).expect(
        409,
      );
      const claims = await Promise.all(
        [1, 2, 3].map(() => workflow(noticeId + '/claim', { token })),
      );
      const [won, ...rest] = claims
        .map((c) => c.body)
        .sort((a, b) => Number(b.claimed) - Number(a.claimed));
      expect(rest).toEqual([{ claimed: false }, { claimed: false }]);
      expect(won).toMatchObject({ kind: 'SCHEDULED', jobTitle: 'E2E' });
      expect(won).not.toHaveProperty('score');
      expect(won.trackingUrl).toMatch(
        new RegExp('^https://web\\.e2e\\.test/theo-doi-ho-so#' + id + '/'),
      );
      // The link in the mail opens the same application.
      await http()
        .get(`/assessment/candidates/${id}/test`)
        .set('X-Tracking-Token', won.trackingUrl.split('/').pop())
        .expect(200);
      expect(tracking).toBeTruthy();
      await workflow(noticeId + '/result', { token, status: 'SENT' }).expect(
        200,
      );
      await workflow(noticeId + '/result', { token, status: 'SENT' }).expect(
        200,
      );
      await workflow(noticeId + '/result', { token, status: 'FAILED' }).expect(
        409,
      );
      await notices.sweep();
      expect(received).toHaveLength(1);
      expect(await list(attempt!.id)).toMatchObject([
        { kind: 'SCHEDULED', status: 'SENT' },
      ]);
    });

    it('mails when the test opens and a day before it closes, not after the start', async () => {
      const { attempt } = await apply();
      const { opensAt, closesAt } = attempt!;
      const at = (d: Date, n: number) => new Date(d.getTime() + n * MINUTE);
      const kinds = async () => (await list(attempt!.id)).map((n) => n.kind);
      await notices.sweep(at(opensAt, 1));
      expect(await kinds()).toEqual(['OPENED']);
      await notices.sweep(at(closesAt, -1441));
      expect(await kinds()).toEqual(['OPENED']);
      await notices.sweep(at(closesAt, -1439));
      expect(await kinds()).toEqual(['OPENED', 'CLOSING']);
      const second = await apply();
      await db.testAttempt.update({
        where: { id: second.attempt!.id },
        data: { status: 'IN_PROGRESS', startedAt: new Date() },
      });
      await notices.sweep(at(closesAt, -1439));
      expect(await list(second.attempt!.id)).toEqual([]);
    });

    it('sends one mail when HR reminds right after the opening', async () => {
      const remind = (id: string) =>
        http()
          .post(`/assessment/attempts/${id}/remind`)
          .set('Authorization', hr)
          .send({});
      const first = (await apply()).attempt;
      await openNow(first.id);
      await remind(first.id).expect(201);
      await notices.sweep();
      await notices.sweep();
      expect((await list(first.id)).map((n) => n.kind)).toEqual(['REMINDER']);
      expect(received).toHaveLength(1);
      // The other way round: our own mail is still on its way.
      const second = (await apply()).attempt;
      await openNow(second.id);
      await notices.sweep();
      await remind(second.id).expect(409);
      expect((await list(second.id)).map((n) => n.kind)).toEqual(['OPENED']);
    });

    it('makes one mail when HR reminds while the sweep is running', async () => {
      const { attempt } = await apply();
      await openNow(attempt.id);
      const remind = () =>
        notices.remind(attempt.id).then(
          () => true,
          () => false,
        );
      // Right after the sweep has read its list.
      const read = vi.spyOn(notices as any, 'add');
      read.mockImplementationOnce(async (...args) => {
        expect(await remind()).toBe(true);
        read.mockRestore();
        return (notices as any).add(...args);
      });
      await notices.sweep();
      await notices.sweep();
      expect((await list(attempt.id)).map((n) => n.kind)).toEqual(['REMINDER']);
    });

    it('tells the new deadline after a reminder with the old one', async () => {
      const { attempt } = await apply();
      await db.testAttempt.update({
        where: { id: attempt.id },
        data: { opensAt: minutes(-30 * 60), closesAt: minutes(60) },
      });
      await notices.remind(attempt.id);
      await notices.sweep();
      expect((await list(attempt.id)).map((n) => n.kind)).toEqual(['REMINDER']);
      await http()
        .post(`/assessment/attempts/${attempt.id}/changes`)
        .set('Authorization', hr)
        .send({
          action: 'EXTEND',
          reason: 'Cho thêm giờ',
          closesAt: minutes(5 * 60).toISOString(),
        })
        .expect(201);
      await notices.sweep();
      expect((await list(attempt.id)).map((n) => n.kind)).toEqual([
        'REMINDER',
        'CLOSING',
      ]);
    });

    it('stays out of the way when the webhook is not set up', async () => {
      delete process.env.N8N_TEST_INVITATION_WEBHOOK;
      const { id, attempt } = await apply();
      await notices.sweep();
      expect(received).toHaveLength(0);
      const shown = await http()
        .get(`/assessment/candidates/${id}/attempts`)
        .set('Authorization', hr)
        .expect(200);
      expect(shown.body.attempts[0].notices).toMatchObject([
        { status: 'WAITING', detail: 'NOT_CONFIGURED' },
      ]);
      expect(shown.body.attempts[0].notices[0]).not.toHaveProperty('token');
      process.env.N8N_TEST_INVITATION_WEBHOOK = `http://127.0.0.1:${(n8n.address() as AddressInfo).port}/x`;
      await notices.sweep();
      expect(received).toHaveLength(1);
      expect((await list(attempt!.id))[0].status).toBe('REQUESTED');
    });

    it('retries later while nobody claimed, with a new token', async () => {
      status = 404;
      const { attempt } = await apply();
      await notices.sweep();
      expect(await list(attempt!.id)).toMatchObject([
        { status: 'WAITING', detail: 'WEBHOOK_UNREACHABLE', tries: 1 },
      ]);
      await notices.sweep(minutes(1));
      expect(received).toHaveLength(1);
      status = 202;
      await notices.sweep(minutes(3));
      expect(received).toHaveLength(2);
      const [old, now] = received;
      await workflow(old.noticeId + '/claim', { token: old.token }).expect(
        200,
        { claimed: false },
      );
      const claim = await workflow(now.noticeId + '/claim', {
        token: now.token,
      });
      expect(claim.body.claimed).toBe(true);
    });

    it('never repeats a mail with an unknown result unless HR asks', async () => {
      const { attempt } = await apply();
      await notices.sweep();
      const { noticeId, token } = received[0];
      await workflow(noticeId + '/claim', { token }).expect(200);
      await notices.sweep(minutes(31));
      await notices.sweep(minutes(60));
      expect(received).toHaveLength(1);
      expect((await list(attempt!.id))[0].status).toBe('UNKNOWN');
      const resend = () =>
        http().post(`/assessment/notices/${noticeId}/resend`);
      await resend().expect(401);
      await resend().set('Authorization', hr).expect(201);
      await resend().set('Authorization', hr).expect(409);
      await notices.sweep();
      expect(received).toHaveLength(2);
    });

    it('shows a failed mail in the results until it was sent again', async () => {
      const { id } = await apply();
      const listed = async () =>
        (
          await http()
            .get('/assessment/results')
            .set('Authorization', hr)
            .expect(200)
        ).body.find((r: { candidateId: string }) => r.candidateId === id)
          .notice;
      const report = async (status: string) => {
        const { noticeId, token } = received.at(-1)!;
        await workflow(noticeId + '/claim', { token }).expect(200);
        await workflow(noticeId + '/result', { token, status }).expect(200);
        return noticeId;
      };
      await notices.sweep();
      const noticeId = await report('FAILED');
      const failed = await listed();
      expect(failed).toMatchObject({ status: 'FAILED' });
      expect(Object.keys(failed).sort()).toEqual([
        'detail',
        'kind',
        'sentAt',
        'status',
      ]);
      await notices.sweep();
      expect(received).toHaveLength(1);
      await http()
        .post(`/assessment/notices/${noticeId}/resend`)
        .set('Authorization', hr)
        .expect(201);
      expect((await listed()).status).toBe('WAITING');
      await notices.sweep();
      expect(received).toHaveLength(2);
      await report('SENT');
      expect(await listed()).toMatchObject({ status: 'SENT', detail: '' });
    });

    describe('closing tests nobody took', () => {
      const DAY = 1440 * MINUTE;
      // 08:30 and 02:00 in Vietnam, on a day after everything below.
      const day = Math.floor(Date.now() / DAY) * DAY + 3 * DAY;
      const morning = new Date(day + 1.5 * 60 * MINUTE);
      const night = new Date(day + 19 * 60 * MINUTE);
      const report = async (status: string) => {
        const { noticeId, token } = received.at(-1)!;
        const { body } = await workflow(noticeId + '/claim', { token }).expect(
          200,
        );
        if (body.claimed)
          await workflow(noticeId + '/result', { token, status }).expect(200);
        return body;
      };
      /** Invited and told five days ago, closed an hour ago. */
      async function late() {
        await db.jobTest.update({
          where: { jobId },
          data: { openAfterDays: 0, closeAfterDays: 7 },
        });
        const person = await apply();
        await notices.sweep();
        const claim = await report('SENT');
        const id = person.attempt.id;
        const opensAt = new Date(Date.now() - 7 * DAY);
        await db.testAttempt.update({
          where: { id },
          data: {
            opensAt,
            closesAt: new Date(Date.now() - 60 * MINUTE),
          },
        });
        await db.testNotice.updateMany({
          where: { attemptId: id },
          data: { sentAt: new Date(Date.now() - 5 * DAY), forAt: opensAt },
        });
        received = [];
        return { ...person, attemptId: id, claim };
      }
      const rejection = async (id: string) =>
        (
          (await db.candidate.findUniqueOrThrow({ where: { id } }))
            .parsedSkillsJson as any
        )?.rejection;
      const extend = (attemptId: string) =>
        http()
          .post(`/assessment/attempts/${attemptId}/changes`)
          .set('Authorization', hr)
          .send({
            action: 'EXTEND',
            reason: 'Ứng viên bị ốm',
            closesAt: new Date(Date.now() + 5 * DAY).toISOString(),
          });
      const listed = async (id: string) =>
        (
          await http()
            .get('/assessment/results')
            .set('Authorization', hr)
            .expect(200)
        ).body.find((r: { candidateId: string }) => r.candidateId === id);

      it('thanks and invites in one mail, then closes once and says so in the morning', async () => {
        const { id, attemptId, claim, token, call } = await late();
        expect(claim).toMatchObject({
          kind: 'OPENED',
          firstMail: true,
          autoClose: true,
        });
        await Promise.all([attempts.closeUntaken(), attempts.closeUntaken()]);
        await attempts.closeUntaken();
        expect(await rejection(id)).toMatchObject({
          status: 'REJECTED',
          scenario: 'TEST_NOT_TAKEN',
          attemptId,
        });
        expect(await listed(id)).toMatchObject({
          closed: 'REJECTED',
          autoClosed: true,
        });
        const { body } = await http()
          .get(`/assessment/candidates/${id}/attempts`)
          .set('Authorization', hr);
        expect(
          body.attempts[0].changes.map((c: any) => [c.action, c.actor]),
        ).toEqual([
          ['AUTO_CLOSED', 'Hệ thống'],
          ['AUTO_CLOSE_ON', 'Hệ thống'],
        ]);
        const { body: status } = await http()
          .post(`/recruitment/applications/${id}/status`)
          .send({ token })
          .expect(201);
        expect(status).toMatchObject({ testNotTaken: true });
        await call('post', '/start', { consent: true }).expect(403);
        await notices.sweep(night);
        expect(received).toHaveLength(0);
        await notices.sweep(morning);
        expect(received).toHaveLength(1);
        expect(await report('SENT')).toMatchObject({ kind: 'EXPIRED' });
        await notices.sweep(morning);
        expect(received).toHaveLength(1);
        expect((await list(attemptId)).map((n) => [n.kind, n.status])).toEqual([
          ['OPENED', 'SENT'],
          ['EXPIRED', 'SENT'],
        ]);
      });

      it('shows a failed closing mail and sends it again only when HR asks', async () => {
        const { id } = await late();
        await attempts.closeUntaken();
        await notices.sweep(morning);
        await report('FAILED');
        await notices.sweep(morning);
        expect(received).toHaveLength(1);
        expect((await listed(id)).notice).toMatchObject({
          kind: 'EXPIRED',
          status: 'FAILED',
        });
        await http()
          .post(`/assessment/notices/${received[0].noticeId}/resend`)
          .set('Authorization', hr)
          .expect(201);
        await notices.sweep(morning);
        expect(received).toHaveLength(2);
      });

      it('leaves everyone else to HR', async () => {
        const cases: [
          string,
          (p: Awaited<ReturnType<typeof late>>) => Promise<unknown>,
        ][] = [
          [
            'invited before the rule',
            ({ attemptId }) =>
              db.testAttemptChange.deleteMany({ where: { attemptId } }),
          ],
          [
            'no mail confirmed',
            ({ attemptId }) =>
              db.testNotice.updateMany({
                where: { attemptId },
                data: { status: 'UNKNOWN' },
              }),
          ],
          [
            'told in the last hours',
            ({ attemptId }) =>
              db.testNotice.updateMany({
                where: { attemptId },
                data: { sentAt: new Date(Date.now() - 120 * MINUTE) },
              }),
          ],
          [
            'asked for help',
            ({ call }) =>
              call('post', '/support', { note: 'Máy không có camera' }).expect(
                (r) => expect(r.status).toBeLessThan(300),
              ),
          ],
          [
            'extended by HR and late again',
            async ({ attemptId }) => {
              await extend(attemptId).expect(201);
              await db.testAttempt.update({
                where: { id: attemptId },
                data: { closesAt: new Date(Date.now() - MINUTE) },
              });
            },
          ],
          [
            'already started',
            ({ attemptId }) =>
              db.testAttempt.update({
                where: { id: attemptId },
                data: {
                  status: 'IN_PROGRESS',
                  startedAt: new Date(),
                  expiresAt: new Date(Date.now() + 9 * MINUTE),
                },
              }),
          ],
          [
            'has an interview',
            ({ id }) =>
              db.candidate.update({
                where: { id },
                data: {
                  parsedSkillsJson: {
                    interviewSchedule: { status: 'SCHEDULED' },
                  },
                },
              }),
          ],
          [
            'has a mail on its way',
            async ({ id }) => {
              const run = await db.evaluationRun.create({
                data: { candidateId: id, snapshot: {} },
              });
              await db.evaluationEvent.create({
                data: {
                  evaluationId: run.id,
                  type: 'DELIVERY_REQUESTED',
                  data: { action: 'TALENT_POOL', status: 'UNKNOWN' },
                },
              });
            },
          ],
          [
            'kept for later by HR',
            ({ id }) =>
              db.candidate.update({
                where: { id },
                data: { parsedSkillsJson: { talentPool: { tier: 'A' } } },
              }),
          ],
          [
            'still has time',
            ({ attemptId }) =>
              db.testAttempt.update({
                where: { id: attemptId },
                data: { closesAt: new Date(Date.now() + MINUTE) },
              }),
          ],
        ];
        const people = [];
        for (const [name, prepare] of cases) {
          const person = await late();
          await prepare(person);
          people.push([name, person.id] as const);
        }
        // Someone clear-cut in the same run is still closed.
        const clear = await late();
        await attempts.closeUntaken();
        for (const [name, id] of people)
          expect([name, await rejection(id)]).toEqual([name, undefined]);
        expect(await rejection(clear.id)).toBeTruthy();
        expect(await db.testNotice.count({ where: { kind: 'EXPIRED' } })).toBe(
          1,
        );
      }, 30_000);

      it('never closes for a test HR gave or a paper that was not ready', async () => {
        const blocked = await late();
        await db.testAttempt.update({
          where: { id: blocked.attemptId },
          data: { closesAt: new Date(Date.now() + 60 * MINUTE) },
        });
        await db.testQuestion.updateMany({
          where: { skill: 'E2E' },
          data: { status: 'DRAFT' },
        });
        for (let i = 0; i < 2; i++)
          await blocked.call('post', '/start', { consent: true }).expect(409);
        await db.testAttempt.update({
          where: { id: blocked.attemptId },
          data: { closesAt: new Date(Date.now() - MINUTE) },
        });
        const short = await late();
        await attempts.closeUntaken();
        expect(await rejection(short.id)).toBeUndefined();
        await db.testQuestion.updateMany({
          where: { skill: 'E2E' },
          data: { status: 'APPROVED' },
        });
        await attempts.closeUntaken();
        expect(await rejection(blocked.id)).toBeUndefined();
        expect(await rejection(short.id)).toBeTruthy();
        expect(
          await db.testAttemptChange.count({
            where: { attemptId: blocked.attemptId, action: 'PAPER_NOT_READY' },
          }),
        ).toBe(1);
      });

      it('either starts or closes when both happen at once', async () => {
        for (let i = 0; i < 5; i++) {
          const { id, attemptId, call } = await late();
          // Still open for start(), already over for the sweep.
          await db.testAttempt.update({
            where: { id: attemptId },
            data: { closesAt: new Date(Date.now() + 60 * MINUTE) },
          });
          await db.testNotice.updateMany({
            where: { attemptId },
            data: { sentAt: new Date(Date.now() - 5 * DAY) },
          });
          const [start] = await Promise.all([
            call('post', '/start', { consent: true }),
            attempts.closeUntaken(new Date(Date.now() + 120 * MINUTE)),
          ]);
          const { status } = await db.testAttempt.findUniqueOrThrow({
            where: { id: attemptId },
          });
          const closed = !!(await rejection(id));
          expect([start.status, status, closed]).toEqual(
            closed
              ? [403, 'SCHEDULED', true]
              : [200, 'IN_PROGRESS', false],
          );
        }
      });

      it('opens again when HR gives more time, and drops the waiting mail', async () => {
        const { id, attemptId, call } = await late();
        await attempts.closeUntaken();
        // A refused extension leaves the profile closed.
        await http()
          .post(`/assessment/attempts/${attemptId}/changes`)
          .set('Authorization', hr)
          .send({ action: 'EXTEND', reason: 'Thử lại', closesAt: '2020-01-01' })
          .expect(400);
        expect(await rejection(id)).toBeTruthy();
        await extend(attemptId).expect(201);
        expect(await rejection(id)).toBeUndefined();
        await notices.sweep(morning);
        expect(received).toHaveLength(0);
        expect((await list(attemptId)).at(-1)).toMatchObject({
          kind: 'EXPIRED',
          status: 'CANCELLED',
        });
        await call('post', '/start', { consent: true }).expect(200);
        // What HR decided stays decided.
        const other = await late();
        await db.candidate.update({
          where: { id: other.id },
          data: { parsedSkillsJson: { rejection: { status: 'REJECTED' } } },
        });
        await extend(other.attemptId).expect(409);
      });
    });

    it('sends nothing to a rejected candidate, even after the request', async () => {
      const { id, attempt } = await apply();
      await notices.sweep();
      await db.candidate.update({
        where: { id },
        data: { parsedSkillsJson: { rejection: { status: 'REJECTED' } } },
      });
      const { noticeId, token } = received[0];
      await workflow(noticeId + '/claim', { token }).expect(200, {
        claimed: false,
      });
      expect((await list(attempt!.id))[0].status).toBe('CANCELLED');
      await notices.sweep();
      expect(received).toHaveLength(1);
    });
  });
});
