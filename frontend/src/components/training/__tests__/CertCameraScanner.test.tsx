import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CertCameraScanner } from '../CertCameraScanner';
import { api } from '@/lib/api';

vi.mock('@/lib/api', () => ({
  api: {
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

describe('CertCameraScanner Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-cert-preview');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    }
  });

  it('renders camera capture and image file upload controls', () => {
    render(<CertCameraScanner />);

    expect(
      screen.getByText(/Quét Chứng Chỉ \/ Bằng Cấp bằng Camera/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Mở Camera chụp chứng chỉ/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Chọn ảnh chứng chỉ từ thiết bị/i),
    ).toBeInTheDocument();
  });

  it('scans a certificate image via /training/certifications/scan-camera and populates editable fields', async () => {
    const onScanned = vi.fn();

    vi.mocked(api.post).mockResolvedValueOnce({
      data: {
        certification: {
          id: 'cert-101',
          name: 'AWS Certified Solutions Architect',
          issuer: 'Amazon Web Services',
          issueDate: '2026-02-01T00:00:00.000Z',
          expirationDate: '2029-02-01T00:00:00.000Z',
          credentialId: 'AWS-SAA-2026',
          imageUrl: '/training/certifications/cert-101/image',
          verificationMode: 'CAMERA_VLM_OCR',
          approvalStatus: 'PENDING_APPROVAL',
        },
        extracted: {
          name: 'AWS Certified Solutions Architect',
          issuer: 'Amazon Web Services',
          issueDate: '2026-02-01',
          expirationDate: '2029-02-01',
          credentialId: 'AWS-SAA-2026',
        },
        engine: 'ollama-vision:qwen2.5vl:3b',
        message: 'Đã quét chứng chỉ bằng Camera và gửi vào Cổng HR Duyệt Bán Tự Động.',
      },
    } as any);

    render(<CertCameraScanner onCertificationScanned={onScanned} />);

    const certImg = new File(['fake-cert-image'], 'aws.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(screen.getByLabelText(/Chọn ảnh chứng chỉ từ thiết bị/i), {
      target: { files: [certImg] },
    });

    const scanBtn = await screen.findByRole('button', {
      name: /Quét Local Vision & Gửi HR duyệt/i,
    });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/training/certifications/scan-camera',
        expect.any(FormData),
        expect.any(Object),
      );
      expect(onScanned).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'cert-101',
          verificationMode: 'CAMERA_VLM_OCR',
          approvalStatus: 'PENDING_APPROVAL',
        }),
      );
    });

    expect(
      screen.getByDisplayValue('AWS Certified Solutions Architect'),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue('Amazon Web Services')).toBeInTheDocument();
    expect(screen.getByDisplayValue('AWS-SAA-2026')).toBeInTheDocument();
  });
});
