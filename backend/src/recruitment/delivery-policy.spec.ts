import { afterEach, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import axios from 'axios';
import { EvaluationService } from './evaluation.service.js';
vi.mock('axios', () => ({
  default: { post: vi.fn(async () => ({ status: 202 })) },
}));
const job = { title: 'Backend', description: 'test', requirements: 'NestJS' };
const run = {
  id: 'run',
  candidateId: 'C',
  report: { approvalStatus: 'APPROVED' },
  snapshot: {
    sourceHash: createHash('sha256').update(JSON.stringify(job)).digest('hex'),
  },
};
function setup(status: string) {
  vi.clearAllMocks();
  vi.stubEnv('N8N_SCHEDULE_WEBHOOK', 'https://example.invalid');
  vi.stubEnv('N8N_REJECTION_WEBHOOK', 'https://example.invalid');
  const c: any = {
    id: 'C',
    latestEvaluationId: 'run',
    email: 'test@example.invalid',
    job,
    parsedSkillsJson:
      status === 'SENT' ? { rejection: { status: 'REJECTED' } } : {},
  };
  const events: any = {
    'run:TALENT_POOL': {
      id: 'P',
      data: { status, options: { decision: 'REJECT' } },
    },
  };
  const tx: any = {
    $queryRaw: async () => [],
    candidate: {
      findUnique: async () => c,
      findUniqueOrThrow: async () => c,
      update: async ({ data }: any) => Object.assign(c, data),
    },
    evaluationRun: {
      findUnique: async () => run,
      findUniqueOrThrow: async () => run,
    },
    evaluationEvent: {
      findFirst: async () => null,
      findUnique: async ({ where }: any) => events[where.deduplicationKey],
      create: async ({ data }: any) => {
        if (data.deduplicationKey)
          events[data.deduplicationKey] = { ...data, id: 'M' };
      },
      update: async ({ data }: any) =>
        Object.assign(events['run:TALENT_POOL'], data),
    },
  };
  const svc = new EvaluationService({
    $transaction: async (fn: any) => fn(tx),
  } as any);
  return { c, svc, events };
}
import { reserveSlot, scheduleOptions } from './delivery-policy.js';
afterEach(() => vi.unstubAllEnvs());
const slot = {
  interviewType: 'ONLINE',
  start: '2099-01-01T02:00:00Z',
  interviewer: 'hr@example.org',
};
it('blocks interview after rejection', async () => {
  const { svc } = setup('SENT');
  await expect(svc.followup('C', 'INTERVIEW', slot)).rejects.toThrow(
    'kết thúc',
  );
  expect(axios.post).not.toHaveBeenCalled();
});
it('retries confirmed failure once and ignores stale results', async () => {
  const { svc, events } = setup('FAILED');
  await svc.followup('C', 'TALENT_POOL', { decision: 'REJECT' });
  expect(axios.post).toHaveBeenCalledOnce();
  expect(events['run:TALENT_POOL'].data.status).toBe('PENDING');
  await expect(
    svc.delivery('run', {
      action: 'TALENT_POOL',
      status: 'SENT',
      attemptId: 'stale',
    }),
  ).rejects.toThrow('Lượt gửi cũ');
  await expect(
    svc.followup('C', 'TALENT_POOL', { decision: 'REJECT' }),
  ).rejects.toThrow('Chưa xác nhận');
  expect(axios.post).toHaveBeenCalledOnce();
});
it.each(['PENDING', 'PROCESSING', 'UNKNOWN'])(
  'does not resend %s',
  async (status) => {
    const { svc } = setup(status);
    await expect(
      svc.followup('C', 'TALENT_POOL', { decision: 'REJECT' }),
    ).rejects.toThrow();
    expect(axios.post).not.toHaveBeenCalled();
  },
);
it('blocks a conflicting reservation and requires a valid future date', async () => {
  const { start, end } = scheduleOptions(slot);
  expect(end).toBe('2099-01-01T03:00:00.000Z');
  expect(() =>
    scheduleOptions({ ...slot, start: '2000-01-01T00:00:00Z' }),
  ).toThrow();
  await expect(
    reserveSlot(
      {
        $queryRaw: vi.fn(),
        evaluationEvent: { findFirst: async () => ({ id: 'conflict' }) },
      } as never,
      start,
      end,
    ),
  ).rejects.toThrow('Khung giờ');
});

it('requires the latest reviewed test before dispatch, including legacy requests', async () => {
  const { c, svc } = setup('FAILED');
  c.testAttempts = [{ id: 'new', status: 'SUBMITTED', decision: null }];
  await expect(svc.followup('C', 'INTERVIEW', slot)).rejects.toThrow('Bài thi');
  await expect(
    svc.followup('C', 'TALENT_POOL', { decision: 'REJECT' }),
  ).rejects.toThrow('Bài thi');
  await expect(
    svc.followup('C', 'INTERVIEW', slot, { id: 'old', decision: null }),
  ).rejects.toThrow('Bài thi');
  expect(axios.post).not.toHaveBeenCalled();
});

it('sends the talent pool mail from the file once HR confirmed a fail', async () => {
  const { c, svc } = setup('FAILED');
  c.testAttempts = [{ id: 'new', status: 'SUBMITTED', decision: 'NOT_PASSED' }];
  await expect(svc.followup('C', 'INTERVIEW', slot)).rejects.toThrow('Bài thi');
  await svc.followup('C', 'TALENT_POOL', { decision: 'REJECT' });
  expect(axios.post).toHaveBeenCalledTimes(1);
});

it('answers after an interview without another decision on the test', async () => {
  const { c, svc } = setup('FAILED');
  c.testAttempts = [{ id: 'new', status: 'SUBMITTED', decision: 'ACCEPTED' }];
  const interviewSchedule = { status: 'SCHEDULED', time: slot.start };
  c.parsedSkillsJson = { interviewSchedule };
  await expect(
    svc.followup('C', 'TALENT_POOL', { decision: 'REJECT' }),
  ).rejects.toThrow('lịch phỏng vấn');
  expect(axios.post).not.toHaveBeenCalled();
  interviewSchedule.time = '2020-01-01T02:00:00Z';
  await svc.followup('C', 'TALENT_POOL', { decision: 'REJECT' });
  expect(axios.post).toHaveBeenCalledOnce();
});
