import { describe, expect, it, vi } from 'vitest';
import { TrainingService } from './training.service.js';

describe('TrainingService (Skills, Certifications, ROI & Local LLM Roadmap)', () => {
  const makeService = () => {
    const prismaMock: any = {
      employeeSkill: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 's1',
            userId: 'u1',
            skillName: 'AWS & Kubernetes DevOps',
            currentLevel: 2,
            requiredLevel: 4,
            createdAt: new Date(),
            user: {
              id: 'u1',
              fullName: 'Trần Anh Tân',
              email: 'tan@upcareer.vn',
              department: { name: 'Tech' },
            },
          },
        ]),
        findUnique: vi.fn().mockResolvedValue({
          id: 's1',
          userId: 'u1',
          skillName: 'AWS & Kubernetes DevOps',
          currentLevel: 2,
          requiredLevel: 4,
        }),
        update: vi.fn(({ data }) => Promise.resolve({ id: 's1', ...data })),
      },
      certification: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'c1',
            userId: 'u1',
            name: 'AWS Solutions Architect',
            issuer: 'AWS',
            issueDate: new Date('2025-01-01'),
            expirationDate: new Date(Date.now() + 5 * 86_400_000),
            verificationMode: 'MANUAL',
            approvalStatus: 'APPROVED',
            user: { id: 'u1', fullName: 'Trần Anh Tân', email: 'tan@upcareer.vn', department: { name: 'Tech' } },
          },
        ]),
      },
      trainingROI: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'r1',
            userId: 'u1',
            trainingName: 'AWS Bootcamp',
            description: 'Cloud mastery',
            cost: 10_000_000,
            benefit: 35_000_000,
            trainingDate: new Date(),
            user: { id: 'u1', fullName: 'Trần Anh Tân', email: 'tan@upcareer.vn' },
          },
        ]),
      },
      aiActionProposal: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(({ data }) => Promise.resolve({ id: 'prop-train-1', ...data })),
      },
    };
    const aiMock: any = {
      retrieveContext: vi.fn().mockResolvedValue({
        citations: [{ sourceCode: 'KB-TRAINING-01', title: 'Khung Năng lực Kỹ sư IT' }],
        contextBlock: 'Thang 5 cấp độ, tài trợ 100% chứng chỉ AWS/CKA.',
      }),
      draftTrainingReminderProposal: vi.fn().mockResolvedValue({ status: 'success' }),
    };
    const svc = new TrainingService(prismaMock, aiMock);
    return { svc, prismaMock, aiMock };
  };

  it('prevents EMPLOYEE from modifying requiredLevel while allowing currentLevel update', async () => {
    const { svc, prismaMock } = makeService();
    await svc.updateSkill(
      's1',
      { id: 'u1', role: 'EMPLOYEE' },
      { currentLevel: 3, requiredLevel: 1 },
    );
    expect(prismaMock.employeeSkill.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { currentLevel: 3 },
    });
  });

  it('calculates real Training ROI metrics accurately', async () => {
    const { svc } = makeService();
    const res = await svc.listTrainingRoi({ id: 'hr-1', role: 'HR' });
    expect(res.summary.totalCost).toBe(10_000_000);
    expect(res.summary.totalBenefit).toBe(35_000_000);
    expect(res.summary.netValue).toBe(25_000_000);
    expect(res.summary.roiPercent).toBe(250);
  });

  it('flags certifications expiring within 7 days as URGENT', async () => {
    const { svc } = makeService();
    const list = await svc.listCertifications({ id: 'hr-1', role: 'HR' });
    expect(list[0].expiryStatus).toBe('URGENT');
  });

  it('generates AI Skill Gap & ROI roadmap and creates Semi-Auto COURSE_RECOMMENDATION proposal for HR', async () => {
    const { svc, prismaMock } = makeService();
    const res = await svc.generateAiRoadmap(
      { id: 'hr-1', role: 'HR' },
      { createProposals: true },
    );
    expect(res.proposalsCreated).toBe(1);
    expect(res.roadmap.recommendedRoadmap.length).toBeGreaterThan(0);
    expect(prismaMock.aiActionProposal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          module: 'TRAINING',
          actionType: 'COURSE_RECOMMENDATION',
          webhookPath: '/webhook/recommend-courses',
          status: 'PENDING_APPROVAL',
        }),
      }),
    );
  });

  it('enforces strict HR RBAC on skills creation/deletion, APPROVED certifications, and Training ROI', async () => {
    const { svc, prismaMock } = makeService();
    prismaMock.certification.findUnique = vi.fn().mockResolvedValue({
      id: 'c1',
      userId: 'u1',
      approvalStatus: 'APPROVED',
    });
    const emp = { id: 'u1', role: 'EMPLOYEE' };

    await expect(svc.createSkill(emp, { skillName: 'Hack' })).rejects.toThrow();
    await expect(svc.deleteSkill('s1', emp)).rejects.toThrow();
    await expect(svc.listTrainingRoi(emp)).rejects.toThrow();
    await expect(
      svc.updateCertification('c1', emp, { name: 'Tampered Cert' }),
    ).rejects.toThrow();
    await expect(svc.deleteCertification('c1', emp)).rejects.toThrow();
  });

  it('rejects invalid certification dates and negative ROI updates', async () => {
    const { svc, prismaMock } = makeService();
    const hr = { id: 'hr-1', role: 'HR' };
    prismaMock.trainingROI.findUnique = vi.fn().mockResolvedValue({
      id: 'r1',
      trainingName: 'AWS Bootcamp',
      cost: 1000,
      benefit: 3000,
    });

    await expect(
      svc.createCertification(hr, { name: 'AWS', issueDate: 'not-a-date' }),
    ).rejects.toThrow();
    await expect(svc.updateTrainingRoi('r1', { cost: -500 })).rejects.toThrow();
    await expect(svc.updateTrainingRoi('r1', { benefit: -1 })).rejects.toThrow();
  });

  it('closes matching PENDING_APPROVAL cert proposal as REJECTED when HR rejects a certification in table', async () => {
    const { svc, prismaMock } = makeService();
    const hr = { id: 'hr-1', role: 'HR', email: 'hr@upcareer.vn' };
    prismaMock.certification.findUnique = vi.fn().mockResolvedValue({
      id: 'c-cam-1',
      userId: 'u1',
      name: 'AWS SAA',
      issuer: 'AWS',
      issueDate: new Date('2026-01-01'),
      expirationDate: null,
      approvalStatus: 'PENDING_APPROVAL',
    });
    prismaMock.certification.update = vi.fn().mockResolvedValue({
      id: 'c-cam-1',
      name: 'AWS SAA',
      issuer: 'AWS',
      issueDate: new Date('2026-01-01'),
      expirationDate: null,
      approvalStatus: 'REJECTED',
    });
    prismaMock.aiActionProposal.findMany = vi.fn().mockResolvedValue([
      { id: 'prop-cam-1', targetName: 'Tân', payload: { certificationId: 'c-cam-1' } },
    ]);
    prismaMock.aiActionProposal.update = vi.fn().mockResolvedValue({
      id: 'prop-cam-1',
      status: 'REJECTED',
    });

    const updated = await svc.updateCertification('c-cam-1', hr, {
      approvalStatus: 'REJECTED',
    });

    expect(updated.approvalStatus).toBe('REJECTED');
    expect(prismaMock.aiActionProposal.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'prop-cam-1' },
        data: expect.objectContaining({ status: 'REJECTED' }),
      }),
    );
  });
});
