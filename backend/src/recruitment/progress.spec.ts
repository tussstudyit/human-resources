import 'reflect-metadata';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ConflictException, BadRequestException } from '@nestjs/common';
import { RecruitmentController } from './recruitment.controller.js';
import { RecruitmentService } from './recruitment.service.js';
import { EvaluationService } from './evaluation.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { signAction, verifyAction } from './action-links.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('Recruitment progress and tracking', () => {
  it('limits staff data to HR and managers', () => {
    for (const route of [
      RecruitmentController.prototype.stream,
      RecruitmentController.prototype.deliveries,
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, route)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata('roles', route)).toEqual(['HR', 'MANAGER']);
    }
  });
  it('accepts only current claims and uses one event key per step', async () => {
    const tx = {
      $queryRaw: vi.fn(),
      evaluationRun: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ candidateId: 'test', claimToken: 'claim' }),
        findFirst: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValue({ id: 'run' }),
      },
      evaluationEvent: { upsert: vi.fn() },
    };
    const service = new EvaluationService({
      $transaction: (fn: (txArg: typeof tx) => unknown) => fn(tx),
    } as never);
    await expect(service.progress('run', 'other', 'claim')).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.progress('run', 'PDF', 'wrong')).rejects.toThrow(
      ConflictException,
    );
    expect(await service.progress('run', 'JD', 'claim')).toEqual({
      accepted: false,
    });
    expect(tx.evaluationEvent.upsert).not.toHaveBeenCalled();
    for (let i = 0; i < 2; i++)
      expect(await service.progress('run', 'PDF', 'claim')).toEqual({
        accepted: true,
      });
    expect(tx.evaluationRun.findFirst.mock.calls[0][0].where).toEqual({
      id: 'run',
      status: 'PROCESSING',
      candidate: { latestEvaluationId: 'run' },
    });
    expect(
      tx.evaluationEvent.upsert.mock.calls.map(
        ([arg]) => arg.where.deduplicationKey,
      ),
    ).toEqual(['run:STEP:PDF', 'run:STEP:PDF']);
  });
  it('sends only changed progress and completes after the final event', async () => {
    vi.useFakeTimers();
    const run = { id: 'run', status: 'PROCESSING', events: [] };
    const timeline = vi
      .fn()
      .mockResolvedValueOnce(run)
      .mockResolvedValueOnce(run)
      .mockResolvedValueOnce({ ...run, events: [{}] })
      .mockResolvedValue({ ...run, status: 'NEEDS_REVIEW', events: [{}] });
    const controller = new RecruitmentController(
      {} as never,
      { timeline } as never,
    );
    const next = vi.fn(),
      complete = vi.fn();
    const sub = controller.stream('test').subscribe({ next, complete });
    try {
      await vi.advanceTimersByTimeAsync(6100);
      expect(next.mock.calls.map(([e]) => e.data.status)).toEqual([
        'PROCESSING',
        'PROCESSING',
        'NEEDS_REVIEW',
      ]);
      expect(complete).toHaveBeenCalledOnce();
      expect(timeline).toHaveBeenCalledTimes(4);
    } finally {
      sub.unsubscribe();
    }
  });
  it('isolates tracking links by candidate, purpose and expiry', () => {
    vi.stubEnv('JWT_SECRET', 'test-only-secret');
    vi.useFakeTimers();
    const now = Date.now();
    const token = signAction('candidate', 'job', 'track');
    expect(verifyAction(token, 'candidate', 'track').exp).toBe(
      now + 60 * 86400000,
    );
    expect(() => verifyAction(token, 'candidate', 'rsvp')).toThrow();
    expect(() => verifyAction(token, 'another', 'track')).toThrow();
    vi.setSystemTime(now + 61 * 86400000);
    expect(() => verifyAction(token, 'candidate', 'track')).toThrow();
  });
  it('hides private criteria, notes, unsafe links and obsolete interviews', async () => {
    vi.stubEnv('JWT_SECRET', 'test-only-secret');
    const meeting = {
      time: '2030-12-01T00:00:00Z',
      evaluationId: 'test',
      status: 'SCHEDULED',
      googleMeetUrl: 'https://meet.google.com.example.invalid/abc',
      interviewer: { email: 'private@example.invalid' },
    };
    const row = {
      job: { title: 'Engineer' },
      createdAt: '2026-11-11',
      aiStatus: 'DONE',
      parsedSkillsJson: {
        interviewSchedule: meeting,
        evaluation: { notes: 'internal' },
      },
    };
    const findUnique = vi
      .fn()
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce({
        ...row,
        parsedSkillsJson: {
          ...row.parsedSkillsJson,
          rejection: { status: 'REJECTED' },
        },
      });
    const service = new RecruitmentService(
      { candidate: { findUnique } } as never,
      {} as never,
    );
    const status = await service.applicationStatus('candidate');
    expect(JSON.parse(JSON.stringify(status))).toEqual({
      title: 'Engineer',
      createdAt: row.createdAt,
      status: 'INTERVIEW',
      testNotTaken: false,
      interview: { time: meeting.time, rsvpToken: expect.any(String) },
    });
    expect(await service.applicationStatus('candidate')).toMatchObject({
      status: 'REJECTED',
      interview: null,
    });
  });
  it('prevents a previous invitation from updating a newer evaluation', async () => {
    const tx = {
      $queryRaw: vi.fn(),
      candidate: {
        findUnique: vi
          .fn()
          .mockResolvedValue({
            parsedSkillsJson: {
              interviewSchedule: {
                status: 'SCHEDULED',
                evaluationId: 'current',
                time: new Date(Date.now() + 86400000).toISOString(),
              },
            },
          }),
        update: vi.fn(),
      },
    };
    const service = new RecruitmentService(
      { $transaction: (fn: (txArg: typeof tx) => unknown) => fn(tx) } as never,
      {} as never,
    );
    await expect(
      service.handleCandidateRsvp('candidate', 'CONFIRMED', 'old'),
    ).rejects.toThrow(ConflictException);
    expect(tx.candidate.update).not.toHaveBeenCalled();
  });
});
