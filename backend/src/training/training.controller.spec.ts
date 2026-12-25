import { describe, expect, it, vi } from 'vitest';
import { TrainingController } from './training.controller.js';

describe('TrainingController', () => {
  it('should be defined and delegate to TrainingService and CertVisionService', async () => {
    const trainingServiceMock: any = {
      listSkills: vi.fn().mockResolvedValue({ total: 0, items: [] }),
      listTrainingRoi: vi.fn().mockResolvedValue({ summary: { roiPercent: 0 }, items: [] }),
    };
    const certVisionServiceMock: any = {
      listCertifications: vi.fn(),
      scanAndCreateCertification: vi.fn(),
      updateCertification: vi.fn(),
      reviewCertification: vi.fn().mockResolvedValue({ approvalStatus: 'APPROVED' }),
      getCertificateImageInfo: vi.fn(),
    };
    const controller = new TrainingController(
      trainingServiceMock,
      certVisionServiceMock,
    );
    expect(controller).toBeDefined();
    await controller.listSkills({ id: 'u1', role: 'HR' });
    expect(trainingServiceMock.listSkills).toHaveBeenCalled();
    await controller.reviewCertification('cert-1', 'APPROVED');
    expect(certVisionServiceMock.reviewCertification).toHaveBeenCalledWith(
      'cert-1',
      'APPROVED',
    );
  });
});
