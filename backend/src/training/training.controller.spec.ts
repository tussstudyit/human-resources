import { describe, expect, it, vi } from 'vitest';
import { TrainingController } from './training.controller.js';

describe('TrainingController', () => {
  it('should be defined and delegate to TrainingService', async () => {
    const trainingServiceMock: any = {
      listSkills: vi.fn().mockResolvedValue({ total: 0, items: [] }),
      listTrainingRoi: vi.fn().mockResolvedValue({ summary: { roiPercent: 0 }, items: [] }),
    };
    const controller = new TrainingController(trainingServiceMock);
    expect(controller).toBeDefined();
    await controller.listSkills({ id: 'u1', role: 'HR' });
    expect(trainingServiceMock.listSkills).toHaveBeenCalled();
  });
});
