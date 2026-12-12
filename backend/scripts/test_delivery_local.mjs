// Run after the backend build with node --env-file=.env scripts/test_delivery_local.mjs.
// PostgreSQL exercises real locks and JSON filters. Webhook calls are mocked.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import axios from 'axios';
import { PrismaService } from '../dist/prisma/prisma.service.js';
import { EvaluationService } from '../dist/recruitment/evaluation.service.js';

import { RecruitmentService } from '../dist/recruitment/recruitment.service.js';
import { verifyAction } from '../dist/recruitment/action-links.js';

const originalPost = axios.post;
const deliveries = [];
const rollback = new Error('Rollback test data');
assert.ok(
  ['localhost', '127.0.0.1', '[::1]'].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
process.env.N8N_SCHEDULE_WEBHOOK = 'http://127.0.0.1:1/mock-calendar';
process.env.N8N_REJECTION_WEBHOOK = 'http://127.0.0.1:1/mock-notify';
axios.post = async (url, payload) => deliveries.push({ url, ...payload });
const db = new PrismaService();
try {
  await db.$transaction(async (tx) => {
    const service = new EvaluationService({
      $transaction: (fn) => fn(tx),
      evaluationEvent: tx.evaluationEvent,
    });
    const jd = {
      title: 'Delivery test',
      description: 'Synthetic',
      requirements: 'SQL',
    };
    const job = await tx.jobPost.create({ data: { ...jd, status: 'CLOSED' } });
    const sourceHash = createHash('sha256')
      .update(JSON.stringify(jd))
      .digest('hex');
    async function approved() {
      const candidate = await tx.candidate.create({
        data: {
          name: 'Test',
          email: randomUUID() + '@example.invalid',
          cvUrl: 'synthetic.pdf',
          jobId: job.id,
        },
      });
      const run = await tx.evaluationRun.create({
        data: {
          id: randomUUID(),
          candidateId: candidate.id,
          snapshot: { sourceHash },
          report: { approvalStatus: 'APPROVED' },
          status: 'DONE',
        },
      });
      await tx.candidate.update({
        where: { id: candidate.id },
        data: { latestEvaluationId: run.id },
      });
      return { id: candidate.id, run: run.id };
    }
    const a = await approved(),
      b = await approved();
    const interview = {
      start: '2099-03-15T03:00:00Z',
      interviewer: 'hr@example.org',
      interviewType: 'ONLINE',
    };
    const book = (c) => service.followup(c.id, 'INTERVIEW', interview);
    const reject = (c) =>
      service.followup(c.id, 'TALENT_POOL', { decision: 'REJECT' });
    const claim = async (c, action) => {
      const { attemptId, evaluationId } = deliveries.at(-1);
      assert.equal(evaluationId, c.run);
      const result = await service.claimDelivery(c.run, action, attemptId);
      assert.equal(result.claimed, true);
      assert.equal(result.attemptId, attemptId);
      assert.equal(
        (await service.claimDelivery(c.run, action, attemptId)).claimed,
        false,
      );
      return { attemptId, action };
    };
    const conflict = (promise) =>
      assert.rejects(promise, (e) => e.status === 409);
    await book(a);
    const first = await claim(a, 'INTERVIEW');
    await conflict(book(b));
    await conflict(reject(a));
    await service.delivery(a.run, {
      ...first,
      status: 'FAILED',
      metadata: { errorCode: 'SLOT_BUSY' },
    });
    await book(a);
    const retry = await claim(a, 'INTERVIEW');
    assert.notEqual(first.attemptId, retry.attemptId);
    await conflict(service.delivery(a.run, { ...first, status: 'SENT' }));
    const key = { deduplicationKey: a.run + ':INTERVIEW' };
    const current = await tx.evaluationEvent.findUniqueOrThrow({ where: key });
    await tx.evaluationEvent.update({
      where: key,
      data: {
        data: { ...current.data, expiresAt: '2000-01-01T00:00:00.000Z' },
      },
    });
    await service.expireStaleDeliveries();
    assert.equal(
      (await tx.evaluationEvent.findUniqueOrThrow({ where: key })).data.status,
      'UNKNOWN',
    );
    await conflict(book(a));
    await service.delivery(a.run, {
      ...retry,
      status: 'UNKNOWN',
      metadata: { googleCalendarEventId: 'mock-event' },
    });
    await conflict(book(a));
    await reject(b);
    const result = await claim(b, 'TALENT_POOL');
    await service.delivery(b.run, { ...result, status: 'SENT' });
    const saved = await tx.candidate.findUniqueOrThrow({ where: { id: b.id } });
    assert.equal(saved.parsedSkillsJson.rejection.status, 'REJECTED');
    assert.equal((await reject(b)).duplicate, true);
    await conflict(book(b));
    const c = await approved();
    const start = '2099-03-16T03:00:00Z';
    await service.followup(c.id, 'INTERVIEW', { ...interview, start });
    const invitation = await claim(c, 'INTERVIEW');
    await service.delivery(c.run, {
      ...invitation,
      status: 'SENT',
      metadata: {
        time: start,
        googleMeetUrl: 'https://meet.google.com/abc-defg-hij',
        isRealGoogleMeet: true,
      },
    });
    const recruitment = new RecruitmentService(
      {
        candidate: tx.candidate,
        $transaction: (fn) => fn(tx),
      },
      service,
    );
    const tracker = await recruitment.applicationStatus(c.id);
    assert.equal(tracker.status, 'INTERVIEW');
    assert.equal(
      tracker.interview.meetUrl,
      'https://meet.google.com/abc-defg-hij',
    );
    const link = verifyAction(tracker.interview.rsvpToken, c.id, 'rsvp');
    assert.equal(link.evaluationId, c.run);
    await recruitment.handleCandidateRsvp(
      c.id,
      'RESCHEDULE',
      link.evaluationId,
    );
    assert.equal(
      (await recruitment.applicationStatus(c.id)).interview.rsvpStatus,
      'RESCHEDULE_REQUESTED',
    );
    assert.equal(
      (await recruitment.applicationStatus(b.id)).status,
      'REJECTED',
    );
    const mail = (await service.deliveries()).filter((x) =>
      [a.id, b.id, c.id].includes(x.candidateId),
    );
    assert.equal(mail.length, 4);
    assert.ok(mail.some((x) => x.kind === 'REJECT' && x.status === 'SENT'));
    assert.ok(mail.some((x) => x.kind === 'INTERVIEW' && x.status === 'SENT'));
    assert.equal(deliveries.length, 4);
    throw rollback;
  });
  assert.fail('Rollback expected');
} catch (err) {
  if (err !== rollback) throw err;
  console.log(
    'PASS WF05/06: slot lock, claim once, retry, stale callback, UNKNOWN, rejection, duplicate, tracking, RSVP and mail history. Rolled back.',
  );
} finally {
  axios.post = originalPost;
  await db.$disconnect();
}
