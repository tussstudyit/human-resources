import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import axios from 'axios';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ExtractedCertFields {
  name: string;
  issuer: string | null;
  issueDate: string; // YYYY-MM-DD
  expirationDate: string | null; // YYYY-MM-DD or null
  credentialId: string | null;
}

export interface ScanCertificateInput {
  file: {
    buffer: Buffer;
    mimetype: string;
    originalname?: string;
  };
  userId: string;
  userEmail: string;
  userFullName: string;
  overrides?: {
    name?: string;
    issuer?: string;
    issueDate?: string;
    expirationDate?: string;
    credentialId?: string;
    ocrText?: string;
  };
}

const ALLOWED_CERT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

@Injectable()
export class CertVisionService {
  private readonly logger = new Logger(CertVisionService.name);
  private readonly ollamaBaseUrl =
    process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
  private readonly visionModel =
    process.env.OLLAMA_VISION_MODEL || 'qwen2.5vl:3b';
  private readonly uploadDir = resolve(process.cwd(), 'uploads', 'certificates');

  constructor(private readonly prisma: PrismaService) {}

  async scanAndCreateCertification(input: ScanCertificateInput) {
    const { file, userId, userEmail, userFullName, overrides } = input;

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException(
        'Vui lòng chụp hoặc tải lên ảnh chứng chỉ trước khi quét.',
      );
    }

    if (file.mimetype && !ALLOWED_CERT_MIMES.has(file.mimetype.toLowerCase())) {
      throw new BadRequestException(
        'Chỉ hỗ trợ ảnh chứng chỉ định dạng JPEG, PNG hoặc WebP.',
      );
    }

    // 1. Save original certificate photo locally in uploads/certificates/
    if (!existsSync(this.uploadDir)) {
      mkdirSync(this.uploadDir, { recursive: true });
    }
    const ext = this.resolveSafeExtension(file.mimetype, file.originalname);
    const storedFilename = `cert_${Date.now()}_${randomUUID().slice(0, 8)}${ext}`;
    const storedPath = join(this.uploadDir, storedFilename);
    writeFileSync(storedPath, file.buffer);

    // 2. Run Local Ollama Vision (0% external API keys) with heuristic OCR fallback
    const warnings: string[] = [];
    let engine = `ollama-vision:${this.visionModel}`;
    let visionExtracted = await this.extractWithOllamaVision(file.buffer);

    if (!visionExtracted) {
      engine = overrides?.ocrText?.trim()
        ? 'tesseract-ocr-fallback'
        : 'manual-camera-capture';
      warnings.push(
        `Local Vision (${this.visionModel}) chưa phản hồi; hệ thống dùng chế độ trích xuất cục bộ để bạn rà soát và chỉnh sửa.`,
      );
      visionExtracted = this.extractHeuristicFromText(overrides?.ocrText || '');
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const finalName =
      this.cleanText(overrides?.name) ||
      visionExtracted.name ||
      'Chứng chỉ chuyên môn (Chờ bổ sung tên)';
    const finalIssuer =
      this.cleanText(overrides?.issuer) || visionExtracted.issuer || null;
    const finalIssueDateStr =
      this.normalizeDateString(overrides?.issueDate) ||
      visionExtracted.issueDate ||
      todayIso;
    const finalExpirationDateStr =
      this.normalizeDateString(overrides?.expirationDate) ||
      visionExtracted.expirationDate ||
      null;
    const finalCredentialId =
      this.cleanText(overrides?.credentialId) ||
      visionExtracted.credentialId ||
      null;

    // 3. Create Certification record in PostgreSQL with CAMERA_VLM_OCR + PENDING_APPROVAL
    const created = await this.prisma.certification.create({
      data: {
        name: finalName,
        issuer: finalIssuer,
        issueDate: new Date(`${finalIssueDateStr}T00:00:00.000Z`),
        expirationDate: finalExpirationDateStr
          ? new Date(`${finalExpirationDateStr}T00:00:00.000Z`)
          : null,
        credentialId: finalCredentialId,
        imageUrl: storedFilename,
        verificationMode: 'CAMERA_VLM_OCR',
        approvalStatus: 'PENDING_APPROVAL',
        userId,
      },
    });

    const publicImageUrl = `/training/certifications/${created.id}/image`;
    const updatedCert = await this.prisma.certification.update({
      where: { id: created.id },
      data: { imageUrl: publicImageUrl },
    });

    // 4. Push proposal to Semi-Automatic HR Approval Gate (AiActionProposal)
    const proposal = await this.prisma.aiActionProposal.create({
      data: {
        module: 'TRAINING',
        actionType: 'CERT_VERIFICATION_APPROVAL',
        targetName: userFullName || userEmail,
        targetEmail: userEmail,
        department: 'Đào tạo & Phát triển',
        title: `Duyệt chứng chỉ quét Camera: ${finalName}`,
        aiSummary: [
          `Nhân sự ${userFullName || userEmail} vừa quét chứng chỉ "${finalName}" qua Camera (${engine}).`,
          `Đơn vị cấp: ${finalIssuer || 'Chưa rõ'} | Ngày cấp: ${finalIssueDateStr}${finalExpirationDateStr ? ` | Hết hạn: ${finalExpirationDateStr}` : ' | Không hết hạn'}.`,
          finalCredentialId ? `Mã chứng chỉ: ${finalCredentialId}.` : '',
          `HR vui lòng đối chiếu ảnh chụp gốc (${publicImageUrl}) trước khi phê duyệt lưu chính thức.`,
        ]
          .filter(Boolean)
          .join(' '),
        kbCitations: [
          {
            sourceCode: 'KB-TRAINING-01',
            title: 'Chính sách Đào tạo & Tài trợ Chứng chỉ Quốc tế',
            category: 'TRAINING',
            score: 0.95,
            snippet:
              'Chứng chỉ chụp qua Camera cần HR đối chiếu ảnh gốc và xác nhận thông tin trước khi lưu vào hồ sơ năng lực chính thức.',
          },
        ],
        draftSubject: `[UpCareer] Xác nhận duyệt chứng chỉ chuyên môn: ${finalName}`,
        draftBody: `Xin chào ${userFullName || 'Anh/Chị'},\n\nBộ phận Nhân sự đã đối chiếu ảnh chụp chứng chỉ "${finalName}" (${finalIssuer || 'Đơn vị cấp'}) và xác nhận cập nhật vào hồ sơ đào tạo của bạn.\n\nTrân trọng,\nBộ phận Nhân sự UpCareer`,
        payload: {
          certificationId: updatedCert.id,
          storedFilename,
          imageUrl: publicImageUrl,
          extracted: {
            name: finalName,
            issuer: finalIssuer,
            issueDate: finalIssueDateStr,
            expirationDate: finalExpirationDateStr,
            credentialId: finalCredentialId,
          },
          verificationMode: 'CAMERA_VLM_OCR',
          engine,
          employeeName: userFullName || userEmail,
          employeeEmail: userEmail,
        },
        webhookPath: '/webhook/wf10-cert-expiration-alert',
        status: 'PENDING_APPROVAL',
      },
    });

    return {
      certification: updatedCert,
      proposalId: proposal.id,
      extracted: {
        name: finalName,
        issuer: finalIssuer,
        issueDate: finalIssueDateStr,
        expirationDate: finalExpirationDateStr,
        credentialId: finalCredentialId,
      },
      engine,
      warnings,
      message:
        'Đã quét chứng chỉ bằng Camera và gửi vào Cổng HR Duyệt Bán Tự Động.',
    };
  }

  async listCertifications(userId: string, role: string) {
    const isHrOrManager = role === 'HR' || role === 'MANAGER';
    return this.prisma.certification.findMany({
      where: isHrOrManager ? undefined : { userId },
      include: {
        user: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateCertification(
    id: string,
    userId: string,
    role: string,
    dto: {
      name?: string;
      issuer?: string;
      issueDate?: string;
      expirationDate?: string | null;
      credentialId?: string | null;
    },
  ) {
    const existing = await this.prisma.certification.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy chứng chỉ.');
    }
    const isHr = role === 'HR' || role === 'MANAGER';
    if (!isHr && existing.userId !== userId) {
      throw new ForbiddenException('Bạn không có quyền chỉnh sửa chứng chỉ này.');
    }

    const data: Record<string, any> = {};
    if (dto.name !== undefined && dto.name.trim()) {
      data.name = dto.name.trim();
    }
    if (dto.issuer !== undefined) {
      data.issuer = dto.issuer?.trim() || null;
    }
    if (dto.issueDate !== undefined) {
      const parsed = this.normalizeDateString(dto.issueDate);
      if (!parsed) {
        throw new BadRequestException('Ngày cấp không hợp lệ (YYYY-MM-DD).');
      }
      data.issueDate = new Date(`${parsed}T00:00:00.000Z`);
    }
    if (dto.expirationDate !== undefined) {
      if (!dto.expirationDate) {
        data.expirationDate = null;
      } else {
        const parsed = this.normalizeDateString(dto.expirationDate);
        if (!parsed) {
          throw new BadRequestException('Ngày hết hạn không hợp lệ (YYYY-MM-DD).');
        }
        data.expirationDate = new Date(`${parsed}T00:00:00.000Z`);
      }
    }
    if (dto.credentialId !== undefined) {
      data.credentialId = dto.credentialId?.trim() || null;
    }

    return this.prisma.certification.update({
      where: { id },
      data,
    });
  }

  async reviewCertification(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
  ) {
    const existing = await this.prisma.certification.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy chứng chỉ.');
    }

    return this.prisma.certification.update({
      where: { id },
      data: {
        approvalStatus: decision,
      },
    });
  }

  async getCertificateImageInfo(id: string) {
    const cert = await this.prisma.certification.findUnique({ where: { id } });
    if (!cert) {
      throw new NotFoundException('Không tìm thấy chứng chỉ.');
    }

    // Look up stored filename from matching proposal payload or cert imageUrl
    const proposal = await this.prisma.aiActionProposal.findFirst({
      where: {
        module: 'TRAINING',
        actionType: 'CERT_VERIFICATION_APPROVAL',
      },
      orderBy: { createdAt: 'desc' },
    });

    const payload =
      proposal && typeof proposal.payload === 'object' && proposal.payload !== null
        ? (proposal.payload as Record<string, any>)
        : null;

    let storedFilename =
      payload?.certificationId === id && typeof payload.storedFilename === 'string'
        ? basename(payload.storedFilename)
        : null;

    if (!storedFilename && cert.imageUrl && !cert.imageUrl.startsWith('/')) {
      storedFilename = basename(cert.imageUrl);
    }

    if (!storedFilename) {
      // Fallback: search proposal by scanning proposals for this certificationId
      const allProposals = await this.prisma.aiActionProposal.findMany({
        where: { module: 'TRAINING', actionType: 'CERT_VERIFICATION_APPROVAL' },
        select: { payload: true },
        take: 100,
      });
      for (const item of allProposals) {
        const p = item.payload as Record<string, any> | null;
        if (p?.certificationId === id && typeof p.storedFilename === 'string') {
          storedFilename = basename(p.storedFilename);
          break;
        }
      }
    }

    if (!storedFilename) {
      throw new NotFoundException('Chứng chỉ này không có ảnh chụp đính kèm.');
    }

    const filePath = resolve(this.uploadDir, storedFilename);
    if (!filePath.startsWith(this.uploadDir) || !existsSync(filePath)) {
      throw new NotFoundException('Không tìm thấy tệp ảnh chứng chỉ trên máy chủ.');
    }

    const ext = extname(storedFilename).toLowerCase();
    const mimetype =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';

    return { filePath, mimetype, filename: storedFilename };
  }

  async extractWithOllamaVision(
    imageBuffer: Buffer,
  ): Promise<ExtractedCertFields | null> {
    try {
      const prompt = [
        'Bạn là trợ lý trích xuất thông tin chứng chỉ / bằng cấp chuyên môn cục bộ (AWS, TOEIC, IELTS, CKA, Scrum, Bằng Đại học...).',
        'Hãy đọc ảnh chứng chỉ đính kèm và trả về DUY NHẤT một JSON hợp lệ (không thêm markdown) theo cấu trúc:',
        '{"name": "Tên chứng chỉ", "issuer": "Đơn vị cấp hoặc null", "issueDate": "YYYY-MM-DD hoặc null", "expirationDate": "YYYY-MM-DD hoặc null", "credentialId": "Mã chứng chỉ hoặc null"}',
      ].join('\n');

      const res = await axios.post(
        `${this.ollamaBaseUrl}/api/generate`,
        {
          model: this.visionModel,
          prompt,
          images: [imageBuffer.toString('base64')],
          stream: false,
          format: 'json',
          options: {
            temperature: 0.1,
            num_predict: 500,
          },
        },
        { timeout: 25000 },
      );

      const raw = String(res.data?.response || '').trim();
      if (!raw) return null;

      const parsed = this.parseJsonSafely(raw);
      if (!parsed) {
        return this.extractHeuristicFromText(raw);
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      return {
        name: this.cleanText(parsed.name) || 'Chứng chỉ chuyên môn',
        issuer: this.cleanText(parsed.issuer),
        issueDate: this.normalizeDateString(parsed.issueDate) || todayIso,
        expirationDate: this.normalizeDateString(parsed.expirationDate),
        credentialId: this.cleanText(parsed.credentialId),
      };
    } catch (err: any) {
      this.logger.debug(
        `Ollama Vision (${this.visionModel}) unavailable for cert scan: ${err?.message || 'unknown'}`,
      );
      return null;
    }
  }

  extractHeuristicFromText(text: string): ExtractedCertFields {
    const normalized = String(text || '').trim();
    const todayIso = new Date().toISOString().slice(0, 10);
    if (!normalized) {
      return {
        name: 'Chứng chỉ chuyên môn (Chờ xác nhận)',
        issuer: null,
        issueDate: todayIso,
        expirationDate: null,
        credentialId: null,
      };
    }

    const knownCerts: Array<{ pattern: RegExp; name: string; issuer: string }> = [
      { pattern: /aws\s+certified\s+solutions\s+architect/i, name: 'AWS Certified Solutions Architect', issuer: 'Amazon Web Services' },
      { pattern: /aws\s+(?:certified\s+)?cloud\s+practitioner/i, name: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services' },
      { pattern: /certified\s+kubernetes\s+administrator|\bcka\b/i, name: 'Certified Kubernetes Administrator (CKA)', issuer: 'Cloud Native Computing Foundation' },
      { pattern: /professional\s+scrum\s+master|\bpsm\b/i, name: 'Professional Scrum Master', issuer: 'Scrum.org' },
      { pattern: /\btoeic\b/i, name: 'TOEIC Certificate', issuer: 'ETS' },
      { pattern: /\bielts\b/i, name: 'IELTS Certificate', issuer: 'British Council / IDP' },
      { pattern: /\bistqb\b/i, name: 'ISTQB Certified Tester', issuer: 'ISTQB' },
      { pattern: /google\s+cloud/i, name: 'Google Cloud Certification', issuer: 'Google Cloud' },
    ];

    let name: string | null = null;
    let issuer: string | null = null;

    for (const item of knownCerts) {
      if (item.pattern.test(normalized)) {
        name = item.name;
        issuer = item.issuer;
        break;
      }
    }

    if (!name) {
      const firstMeaningfulLine = normalized
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length >= 4 && l.length <= 100);
      name = firstMeaningfulLine || 'Chứng chỉ chuyên môn (Chờ xác nhận)';
    }

    const dates = this.extractAllDates(normalized);
    const issueDate = dates[0] || todayIso;
    const expirationDate = dates.length > 1 ? dates[1] : null;

    const credMatch = normalized.match(
      /(?:credential\s*id|certificate\s*(?:id|no\.?|number)|mã\s*chứng\s*chỉ|id)\s*[:#\-]?\s*([A-Z0-9\-]{4,32})/i,
    );

    return {
      name,
      issuer,
      issueDate,
      expirationDate,
      credentialId: credMatch ? credMatch[1].trim() : null,
    };
  }

  private extractAllDates(text: string): string[] {
    const found: string[] = [];
    const isoMatches = text.match(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/g) || [];
    for (const m of isoMatches) {
      const norm = this.normalizeDateString(m);
      if (norm && !found.includes(norm)) found.push(norm);
    }

    const dmyMatches = text.match(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2})\b/g) || [];
    for (const m of dmyMatches) {
      const parts = m.split(/[-/.]/);
      const norm = this.normalizeDateString(`${parts[2]}-${parts[1]}-${parts[0]}`);
      if (norm && !found.includes(norm)) found.push(norm);
    }
    return found;
  }

  private normalizeDateString(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') return null;

    const iso = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (iso) {
      const y = Number(iso[1]);
      const m = Number(iso[2]);
      const d = Number(iso[3]);
      if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    const dmy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (dmy) {
      const d = Number(dmy[1]);
      const m = Number(dmy[2]);
      const y = Number(dmy[3]);
      if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
    return null;
  }

  private resolveSafeExtension(mimetype?: string, originalname?: string): string {
    const mime = (mimetype || '').toLowerCase();
    if (mime === 'image/png') return '.png';
    if (mime === 'image/webp') return '.webp';
    const ext = extname(originalname || '').toLowerCase();
    if (ext === '.png' || ext === '.webp' || ext === '.jpg' || ext === '.jpeg') {
      return ext;
    }
    return '.jpg';
  }

  private cleanText(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') return null;
    return trimmed;
  }

  private parseJsonSafely(raw: string): Record<string, any> | null {
    try {
      const cleaned = raw
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) return null;
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
  }
}
