import { describe, expect, it, vi } from 'vitest';
import { OnboardingService } from './onboarding.service.js';

describe('OnboardingService (Real DB + Local LLM + Semi-Auto Approval)', () => {
  const makeService = () => {
    const prismaMock: any = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u1',
          fullName: 'Trần Anh Tân',
          email: 'tan@upcareer.vn',
          role: 'EMPLOYEE',
          department: { name: 'Tech' },
        }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      onboardingTask: {
        findMany: vi.fn().mockResolvedValue([
          { id: 't1', userId: 'u1', title: 'Hồ sơ', isCompleted: true },
          { id: 't2', userId: 'u1', title: 'Nhận tài khoản công ty', isCompleted: false },
        ]),
        findUnique: vi.fn().mockResolvedValue({
          id: 't2',
          userId: 'u1',
          title: 'Nhận tài khoản công ty',
          isCompleted: false,
          user: {
            id: 'u1',
            fullName: 'Trần Anh Tân',
            email: 'tan@upcareer.vn',
            role: 'EMPLOYEE',
            department: { name: 'Tech' },
          },
        }),
        update: vi.fn().mockResolvedValue({
          id: 't2',
          userId: 'u1',
          title: 'Nhận tài khoản công ty',
          isCompleted: true,
          user: {
            id: 'u1',
            fullName: 'Trần Anh Tân',
            email: 'tan@upcareer.vn',
            role: 'EMPLOYEE',
            department: { name: 'Tech' },
          },
        }),
        createMany: vi.fn().mockResolvedValue({ count: 5 }),
      },
      aiActionProposal: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue({
          id: 'prop-1',
          module: 'ONBOARDING',
          targetName: 'Trần Anh Tân',
          targetEmail: 'tan@upcareer.vn',
          payload: {
            userId: 'u1',
            startDate: '2026-12-26',
            tasks: [
              { title: 'Nhiệm vụ AI 1', description: 'Mô tả 1', category: 'Đào tạo', dueDaysFromNow: 7 },
              { title: 'Hồ sơ', description: 'Đã tồn tại', category: 'Hành chính', dueDaysFromNow: 2 },
            ],
          },
        }),
        create: vi.fn(({ data }) => Promise.resolve({ id: 'prop-new', ...data })),
        update: vi.fn(({ data }) => Promise.resolve({ id: 'prop-1', ...data })),
      },
    };
    const aiMock: any = {
      retrieveContext: vi.fn().mockResolvedValue({
        citations: [{ sourceCode: 'KB-ONBOARD-01', title: 'Cẩm nang Hội nhập' }],
        contextBlock: 'Quy định hội nhập tuần đầu và thử việc 60 ngày',
      }),
      reindexAll: vi.fn().mockResolvedValue({}),
    };
    const svc = new OnboardingService(prismaMock, aiMock);
    return { svc, prismaMock, aiMock };
  };

  it('computes real progress percentage and returns user tasks from PostgreSQL', async () => {
    const { svc } = makeService();
    const res = await svc.getUserTasksWithProgress('u1');
    expect(res.summary.total).toBe(2);
    expect(res.summary.completed).toBe(1);
    expect(res.summary.progressPercent).toBe(50);
    expect(res.summary.isBelowThreshold).toBe(false);
    expect(res.itProvisioningStatus.provisioned).toBe(false);
    expect(res.itProvisioningStatus.pendingApproval).toBe(false);
  });

  it('reports pendingApproval=true in itProvisioningStatus while IT request awaits HR review', async () => {
    const { svc, prismaMock } = makeService();
    prismaMock.aiActionProposal.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'prop-pending',
        module: 'ONBOARDING',
        actionType: 'IT_PROVISIONING',
        targetEmail: 'tan@upcareer.vn',
        status: 'PENDING_APPROVAL',
      });

    const res = await svc.getUserTasksWithProgress('u1');
    expect(res.itProvisioningStatus.provisioned).toBe(false);
    expect(res.itProvisioningStatus.pendingApproval).toBe(true);
    expect(res.itProvisioningStatus.approvedBy).toBeNull();
  });

  it('routes IT account completion through Semi-Auto AiActionProposal instead of bypassing HR', async () => {
    const { svc, prismaMock } = makeService();
    const res = await svc.toggleTaskStatus('t2', { id: 'u1', role: 'EMPLOYEE' });
    expect(res.task.isCompleted).toBe(true);
    expect(res.proposalCreated).toBeTruthy();
    expect(prismaMock.aiActionProposal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          module: 'ONBOARDING',
          actionType: 'IT_PROVISIONING',
          webhookPath: '/webhook/it-provisioning',
          status: 'PENDING_APPROVAL',
        }),
      }),
    );
  });

  it('generates 30-day AI onboarding plan with KB RAG context and creates PENDING_APPROVAL proposal', async () => {
    const { svc, prismaMock, aiMock } = makeService();
    const res = await svc.generateAiOnboardingPlan(
      { id: 'hr-1', role: 'HR' },
      { userId: 'u1', roleTitle: 'NestJS Backend Engineer' },
    );
    expect(aiMock.retrieveContext).toHaveBeenCalled();
    expect(res.plan.tasks.length).toBeGreaterThanOrEqual(5);
    expect(res.proposal.module).toBe('ONBOARDING');
    expect(res.proposal.webhookPath).toBe('/webhook/it-provisioning');
    expect(prismaMock.aiActionProposal.create).toHaveBeenCalled();
  });

  it('applies only non-duplicate AI-proposed onboarding tasks to PostgreSQL', async () => {
    const { svc, prismaMock } = makeService();
    const res = await svc.applyProposalTasks('prop-1');
    expect(res.insertedCount).toBe(1);
    expect(prismaMock.onboardingTask.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ title: 'Nhiệm vụ AI 1', userId: 'u1' }),
      ]),
    });
  });

  it('blocks EMPLOYEE from creating, editing, deleting onboarding tasks or generating AI 30-day plan', async () => {
    const { svc } = makeService();
    const emp = { id: 'u1', role: 'EMPLOYEE' };
    await expect(svc.createTask(emp, { title: 'Tự tạo task' })).rejects.toThrow();
    await expect(svc.updateTask('t2', emp, { title: 'Sửa nội dung' })).rejects.toThrow();
    await expect(svc.deleteTask('t2', emp)).rejects.toThrow();
    await expect(
      svc.generateAiOnboardingPlan(emp, { userId: 'u1', roleTitle: 'Dev' }),
    ).rejects.toThrow();
  });
});
