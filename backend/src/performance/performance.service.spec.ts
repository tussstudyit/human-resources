import { describe, expect, it, vi } from 'vitest';
import { PerformanceService } from './performance.service.js';

describe('PerformanceService (Real DB + Local LLM 360° Summary + Semi-Auto)', () => {
  const makeService = () => {
    const prismaMock: any = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u1',
          fullName: 'Trần Anh Tân',
          email: 'tan@upcareer.vn',
          role: 'EMPLOYEE',
          department: { name: 'Kỹ thuật & AI' },
        }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'u1',
            fullName: 'Trần Anh Tân',
            email: 'tan@upcareer.vn',
            role: 'EMPLOYEE',
            department: { name: 'Kỹ thuật & AI' },
            feedbackReceived: [],
            kpiMetrics: [{ id: 'k1', actualValue: 90, targetValue: 100, period: '2026-Q4' }],
          },
        ]),
      },
      kpiMetric: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'k1',
            userId: 'u1',
            metricName: 'Hoàn thành Sprint',
            targetValue: 100,
            actualValue: 90,
            period: '2026-Q4',
            user: { fullName: 'Trần Anh Tân', email: 'tan@upcareer.vn', department: { name: 'Tech' } },
          },
        ]),
        create: vi.fn(({ data }) => Promise.resolve({ id: 'k-new', ...data })),
      },
      feedback: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'f1',
            reviewerId: 'u2',
            revieweeId: 'u1',
            score: 4,
            comment: 'Phối hợp rất tốt trong dự án AI.',
            period: '2026-Q4',
            reviewer: { fullName: 'Nguyên' },
            reviewee: { fullName: 'Trần Anh Tân' },
          },
        ]),
      },
      aiActionProposal: {
        create: vi.fn(({ data }) => Promise.resolve({ id: 'prop-perf-1', ...data })),
      },
    };
    const aiMock: any = {
      retrieveContext: vi.fn().mockResolvedValue({
        citations: [{ sourceCode: 'KB-PERF-01', title: 'Quy chế 360°' }],
        contextBlock: 'Tỷ trọng 60% KPI + 40% 360°.',
      }),
    };
    const svc = new PerformanceService(prismaMock, aiMock);
    return { svc, prismaMock, aiMock };
  };

  it('computes 60/40 weighted score, rating band, and creates PENDING_APPROVAL proposal via generateAiPerformanceSummary', async () => {
    const { svc, prismaMock, aiMock } = makeService();
    const res = await svc.generateAiPerformanceSummary({
      userId: 'u1',
      period: '2026-Q4',
    });
    // KPI = 90%, Feedback = 4/5 = 80% -> 90*0.6 + 80*0.4 = 54 + 32 = 86% (Hạng A)
    expect(res.metrics.weightedScorePercent).toBe(86);
    expect(res.metrics.ratingBand).toContain('Hạng A');
    expect(prismaMock.kpiMetric.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'u1', period: '2026-Q4' }),
      }),
    );
    expect(aiMock.retrieveContext).toHaveBeenCalled();
    expect(prismaMock.aiActionProposal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          module: 'PERFORMANCE',
          webhookPath: '/webhook/feedback-reminder',
          status: 'PENDING_APPROVAL',
        }),
      }),
    );
  });

  it('scopes public self-feedback lookup by reviewerId so peer feedback is never overwritten', async () => {
    const { svc, prismaMock } = makeService();
    prismaMock.feedback.findFirst = vi.fn().mockResolvedValue(null);
    prismaMock.feedback.create = vi.fn(({ data }) => Promise.resolve({ id: 'fb-self', ...data }));

    await svc.createFeedbackPublic({
      email: 'tan@upcareer.vn',
      score: 5,
      comment: 'Tự đánh giá Q4',
      period: '2026-Q4',
    });

    expect(prismaMock.feedback.findFirst).toHaveBeenCalledWith({
      where: { reviewerId: 'u1', revieweeId: 'u1', period: '2026-Q4' },
    });
  });

  it('creates Semi-Auto 360° reminder proposal for pending employees', async () => {
    const { svc, prismaMock } = makeService();
    const res = await svc.createReminderProposal({ period: '2026-Q4' });
    expect(res.pendingCount).toBe(1);
    expect(res.proposal.module).toBe('PERFORMANCE');
    expect(prismaMock.aiActionProposal.create).toHaveBeenCalled();
  });

  it('blocks EMPLOYEE from creating/updating/deleting KPIs and hides scores on public employees route', async () => {
    const { svc } = makeService();
    await expect(
      svc.upsertKpi(
        'u1',
        { metricName: 'Fake KPI', targetValue: 100, actualValue: 100, period: '2026-Q4' },
        'EMPLOYEE',
      ),
    ).rejects.toThrow();
    await expect(
      svc.updateKpi('k1', { id: 'u1', role: 'EMPLOYEE' }, { actualValue: 999 }),
    ).rejects.toThrow();
    await expect(
      svc.deleteKpi('k1', { id: 'u1', role: 'EMPLOYEE' }),
    ).rejects.toThrow();
    await expect(
      svc.deleteFeedback('f1', { id: 'u1', role: 'EMPLOYEE' }),
    ).rejects.toThrow();

    const publicList = await svc.getEmployeesForReview('2026-Q4', false);
    expect((publicList[0] as any).avgKpiPercent).toBeUndefined();
    expect((publicList[0] as any).avgFeedbackScore).toBeUndefined();
  });
});
