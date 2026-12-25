import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import { existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { CertVisionService } from './cert-vision.service.js';

vi.mock('axios');

describe('CertVisionService', () => {
  const createdFiles: string[] = [];

  const mockPrisma = {
    certification: {
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    aiActionProposal: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  };

  let service: CertVisionService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CertVisionService(mockPrisma as any);
  });

  it('rejects missing or non-image uploads', async () => {
    await expect(
      service.scanAndCreateCertification({
        file: { buffer: Buffer.alloc(0), mimetype: 'image/jpeg' },
        userId: 'user-1',
        userEmail: 'nhan@upcareer.vn',
        userFullName: 'Nguyễn Thành Nhân',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.scanAndCreateCertification({
        file: { buffer: Buffer.from('pdf-data'), mimetype: 'application/pdf' },
        userId: 'user-1',
        userEmail: 'nhan@upcareer.vn',
        userFullName: 'Nguyễn Thành Nhân',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('extracts certificate JSON via Local Ollama Vision, saves Certification as PENDING_APPROVAL, and creates HR approval proposal', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        response: JSON.stringify({
          name: 'AWS Certified Solutions Architect',
          issuer: 'Amazon Web Services',
          issueDate: '2026-01-15',
          expirationDate: '2029-01-15',
          credentialId: 'AWS-SAA-998877',
        }),
      },
    } as any);

    mockPrisma.certification.create.mockImplementationOnce(async ({ data }) => {
      if (data.imageUrl) {
        createdFiles.push(
          join(resolve(process.cwd(), 'uploads', 'certificates'), data.imageUrl),
        );
      }
      return { id: 'cert-uuid-1', ...data };
    });

    mockPrisma.certification.update.mockImplementationOnce(async ({ data }) => ({
      id: 'cert-uuid-1',
      name: 'AWS Certified Solutions Architect',
      issuer: 'Amazon Web Services',
      issueDate: new Date('2026-01-15T00:00:00.000Z'),
      expirationDate: new Date('2029-01-15T00:00:00.000Z'),
      credentialId: 'AWS-SAA-998877',
      verificationMode: 'CAMERA_VLM_OCR',
      approvalStatus: 'PENDING_APPROVAL',
      ...data,
    }));

    mockPrisma.aiActionProposal.create.mockResolvedValueOnce({
      id: 'proposal-uuid-1',
      status: 'PENDING_APPROVAL',
    });

    const result = await service.scanAndCreateCertification({
      file: {
        buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
        mimetype: 'image/jpeg',
        originalname: 'aws_cert.jpg',
      },
      userId: 'user-1',
      userEmail: 'nhan@upcareer.vn',
      userFullName: 'Nguyễn Thành Nhân',
    });

    expect(result.engine).toContain('ollama-vision:');
    expect(result.proposalId).toBe('proposal-uuid-1');
    expect(result.extracted).toEqual({
      name: 'AWS Certified Solutions Architect',
      issuer: 'Amazon Web Services',
      issueDate: '2026-01-15',
      expirationDate: '2029-01-15',
      credentialId: 'AWS-SAA-998877',
    });

    expect(mockPrisma.certification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          verificationMode: 'CAMERA_VLM_OCR',
          approvalStatus: 'PENDING_APPROVAL',
          userId: 'user-1',
        }),
      }),
    );

    expect(mockPrisma.aiActionProposal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          module: 'TRAINING',
          actionType: 'CERT_VERIFICATION_APPROVAL',
          status: 'PENDING_APPROVAL',
        }),
      }),
    );

    // Cleanup synthetic uploaded file
    for (const f of createdFiles) {
      if (existsSync(f)) rmSync(f, { force: true });
    }
  });

  it('extracts certificate fields heuristically when Ollama Vision is unavailable', () => {
    const extracted = service.extractHeuristicFromText(
      'Certified Kubernetes Administrator (CKA)\nIssued: 15/03/2026\nExpires: 15/03/2029\nCredential ID: LF-CKA-202699',
    );

    expect(extracted).toEqual({
      name: 'Certified Kubernetes Administrator (CKA)',
      issuer: 'Cloud Native Computing Foundation',
      issueDate: '2026-03-15',
      expirationDate: '2029-03-15',
      credentialId: 'LF-CKA-202699',
    });
  });
});
