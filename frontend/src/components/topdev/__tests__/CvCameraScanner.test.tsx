import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import { CvCameraScanner } from '../CvCameraScanner';

vi.mock('axios', () => ({
  default: {
    post: vi.fn(),
    create: vi.fn(() => ({
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() },
      },
    })),
  },
}));

describe('CvCameraScanner Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-preview');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    }
  });

  it('renders camera controls and file picker fallback', () => {
    render(<CvCameraScanner onScanComplete={vi.fn()} />);

    expect(
      screen.getByText(/Quét CV bản giấy bằng Camera/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Mở Camera chụp CV/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/Chọn ảnh chụp CV từ thiết bị/i),
    ).toBeInTheDocument();
  });

  it('uploads captured CV image to /recruitment/cv/scan-camera and returns PDF + extracted fields', async () => {
    const onScanComplete = vi.fn();
    const fakePdfBase64 = btoa('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');

    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        pdfBase64: fakePdfBase64,
        filename: 'cv_camera_scan_20261225.pdf',
        pageCount: 1,
        engine: 'ollama-vision:qwen2.5vl:3b',
        extractedFields: {
          name: 'Nguyễn Thành Nhân',
          email: 'nhan@upcareer.vn',
          phone: '0912345678',
        },
        warnings: [],
      },
    });

    render(<CvCameraScanner onScanComplete={onScanComplete} />);

    const imgFile = new File(['fake-jpeg-bytes'], 'paper_cv.jpg', {
      type: 'image/jpeg',
    });
    const input = screen.getByLabelText(/Chọn ảnh chụp CV từ thiết bị/i);
    fireEvent.change(input, { target: { files: [imgFile] } });

    const scanBtn = await screen.findByRole('button', {
      name: /Tạo PDF & Tự điền form ứng tuyển/i,
    });
    fireEvent.click(scanBtn);

    await waitFor(() => {
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/recruitment/cv/scan-camera'),
        expect.any(FormData),
        expect.any(Object),
      );
      expect(onScanComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          pageCount: 1,
          engine: 'ollama-vision:qwen2.5vl:3b',
          extractedFields: {
            name: 'Nguyễn Thành Nhân',
            email: 'nhan@upcareer.vn',
            phone: '0912345678',
          },
        }),
      );
    });

    const calledArg = onScanComplete.mock.calls[0][0];
    expect(calledArg.file).toBeInstanceOf(File);
    expect(calledArg.file.name).toBe('cv_camera_scan_20261225.pdf');
    expect(calledArg.file.type).toBe('application/pdf');
  });
});
