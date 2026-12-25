import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import { BadRequestException } from '@nestjs/common';
import { CvCameraService } from './cv-camera.service.js';

vi.mock('axios');

// Minimal valid JPEG header containing SOF0 (width=640, height=480)
const SYNTHETIC_JPEG = Buffer.from([
  0xff, 0xd8, // SOI
  0xff, 0xc0, 0x00, 0x11, 0x08, // SOF0, len=17, precision=8
  0x01, 0xe0, // height = 480
  0x02, 0x80, // width = 640
  0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  0xff, 0xd9, // EOI
]);

describe('CvCameraService', () => {
  let service: CvCameraService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CvCameraService();
  });

  it('rejects empty page list or more than 4 pages', async () => {
    await expect(service.scanPaperCv([])).rejects.toThrow(BadRequestException);
    const fivePages = Array.from({ length: 5 }, () => ({
      buffer: SYNTHETIC_JPEG,
      mimetype: 'image/jpeg',
    }));
    await expect(service.scanPaperCv(fivePages)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('extracts contact info via Ollama Local Vision and builds a valid %PDF-1.4 file', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        response: JSON.stringify({
          name: 'Nguyễn Thành Nhân',
          email: 'nhan.dev@upcareer.vn',
          phone: '0912 345 678',
          fullText:
            'Nguyễn Thành Nhân\nBackend & DevOps Engineer\nnhan.dev@upcareer.vn\n0912 345 678\nSkills: NestJS, Docker, Kubernetes',
        }),
      },
    } as any);

    const result = await service.scanPaperCv([
      { buffer: SYNTHETIC_JPEG, mimetype: 'image/jpeg', originalname: 'p1.jpg' },
    ]);

    expect(result.engine).toContain('ollama-vision:');
    expect(result.pageCount).toBe(1);
    expect(result.filename).toMatch(/^cv_camera_scan_\d{8}\.pdf$/);
    expect(result.extractedFields).toEqual({
      name: 'Nguyễn Thành Nhân',
      email: 'nhan.dev@upcareer.vn',
      phone: '0912345678',
    });

    const pdfBuf = Buffer.from(result.pdfBase64, 'base64');
    expect(pdfBuf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdfBuf.toString('latin1')).toContain('/DCTDecode');
    expect(pdfBuf.toString('latin1')).toContain('nhan.dev@upcareer.vn');
  });

  it('falls back cleanly to heuristic OCR extraction when Ollama Vision is unreachable', async () => {
    vi.mocked(axios.post).mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const result = await service.scanPaperCv(
      [
        { buffer: SYNTHETIC_JPEG, mimetype: 'image/jpeg' },
        { buffer: SYNTHETIC_JPEG, mimetype: 'image/jpeg' },
      ],
      'Họ và tên: Trần Minh Khôi\nEmail: khoi.tran@example.com\nSĐT: +84 987 654 321\nKinh nghiệm: React, TypeScript',
    );

    expect(result.engine).toBe('tesseract-ocr-fallback');
    expect(result.pageCount).toBe(2);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.extractedFields).toEqual({
      name: 'Trần Minh Khôi',
      email: 'khoi.tran@example.com',
      phone: '+84987654321',
    });

    const pdfBuf = Buffer.from(result.pdfBase64, 'base64');
    expect(pdfBuf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });
});
