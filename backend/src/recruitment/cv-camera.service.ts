import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

export interface ScannedCvContactFields {
  name: string | null;
  email: string | null;
  phone: string | null;
}

export interface ScanPaperCvResult {
  pdfBase64: string;
  filename: string;
  pageCount: number;
  extractedFields: ScannedCvContactFields;
  extractedText: string;
  engine: string;
  warnings: string[];
}

export interface PageImageInput {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

@Injectable()
export class CvCameraService {
  private readonly logger = new Logger(CvCameraService.name);
  private readonly ollamaBaseUrl =
    process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
  private readonly visionModel =
    process.env.OLLAMA_VISION_MODEL || 'qwen2.5vl:3b';

  async scanPaperCv(
    pages: PageImageInput[],
    clientOcrText?: string,
  ): Promise<ScanPaperCvResult> {
    if (!pages || pages.length === 0) {
      throw new BadRequestException(
        'Vui lòng chụp hoặc tải lên ít nhất 1 trang ảnh CV.',
      );
    }

    if (pages.length > 4) {
      throw new BadRequestException(
        'Hỗ trợ tối đa 4 trang CV bản giấy mỗi lần quét.',
      );
    }

    for (const page of pages) {
      if (!page.buffer || page.buffer.length === 0) {
        throw new BadRequestException('Ảnh chụp CV bị trống. Vui lòng chụp lại.');
      }
      if (
        page.mimetype &&
        !ALLOWED_IMAGE_MIMES.has(page.mimetype.toLowerCase())
      ) {
        throw new BadRequestException(
          'Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WebP.',
        );
      }
    }

    const warnings: string[] = [];
    let engine = 'browser-canvas-pdf';
    let extractedText = (clientOcrText || '').trim();
    let extractedFields: ScannedCvContactFields = {
      name: null,
      email: null,
      phone: null,
    };

    const ollamaResult = await this.extractWithOllamaVision(pages);
    if (ollamaResult) {
      engine = `ollama-vision:${this.visionModel}`;
      if (ollamaResult.text) {
        extractedText = ollamaResult.text;
      }
      extractedFields = {
        name: ollamaResult.fields.name || null,
        email: ollamaResult.fields.email || null,
        phone: ollamaResult.fields.phone || null,
      };
    } else {
      warnings.push(
        `Local Vision (${this.visionModel}) chưa phản hồi; đã chuyển sang chế độ đóng gói PDF & trích xuất cục bộ.`,
      );
      if (extractedText) {
        engine = 'tesseract-ocr-fallback';
      }
    }

    const heuristicFields = this.extractContactFromText(extractedText);
    extractedFields = {
      name: extractedFields.name || heuristicFields.name,
      email: extractedFields.email || heuristicFields.email,
      phone: extractedFields.phone || heuristicFields.phone,
    };

    const pdfBuffer = this.buildPdfFromPages(pages, extractedText);
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const filename = `cv_camera_scan_${stamp}.pdf`;

    return {
      pdfBase64: pdfBuffer.toString('base64'),
      filename,
      pageCount: pages.length,
      extractedFields,
      extractedText,
      engine,
      warnings,
    };
  }

  /**
   * Call Local Ollama Vision model (0% external API keys).
   */
  async extractWithOllamaVision(
    pages: PageImageInput[],
  ): Promise<{ text: string; fields: ScannedCvContactFields } | null> {
    try {
      const imagesBase64 = pages.slice(0, 2).map((p) => p.buffer.toString('base64'));
      const prompt = [
        'Bạn là bộ đọc CV bản giấy tiếng Việt/Anh cục bộ.',
        'Hãy đọc ảnh CV đính kèm và trả về DUY NHẤT một JSON hợp lệ theo mẫu sau (không thêm markdown):',
        '{"name": "Họ tên ứng viên hoặc null", "email": "email hoặc null", "phone": "số điện thoại hoặc null", "fullText": "toàn bộ nội dung văn bản đọc được từ CV"}',
      ].join('\n');

      const res = await axios.post(
        `${this.ollamaBaseUrl}/api/generate`,
        {
          model: this.visionModel,
          prompt,
          images: imagesBase64,
          stream: false,
          format: 'json',
          options: {
            temperature: 0.1,
            num_predict: 1200,
          },
        },
        { timeout: 25000 },
      );

      const raw = String(res.data?.response || '').trim();
      if (!raw) return null;

      const parsed = this.parseJsonSafely(raw);
      if (!parsed) {
        return {
          text: raw,
          fields: this.extractContactFromText(raw),
        };
      }

      const fullText =
        typeof parsed.fullText === 'string' && parsed.fullText.trim()
          ? parsed.fullText.trim()
          : raw;

      return {
        text: fullText,
        fields: {
          name: this.cleanString(parsed.name),
          email: this.cleanEmail(parsed.email),
          phone: this.cleanPhone(parsed.phone),
        },
      };
    } catch (err: any) {
      this.logger.debug(
        `Ollama Vision (${this.visionModel}) unavailable: ${err?.message || 'unknown'}`,
      );
      return null;
    }
  }

  extractContactFromText(text: string): ScannedCvContactFields {
    const normalized = String(text || '').trim();
    if (!normalized) {
      return { name: null, email: null, phone: null };
    }

    const emailMatch = normalized.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
    const phoneMatch = normalized.match(
      /(?:\+84|84|0)(?:[ .()-]*\d){8,10}(?!\d)/,
    );

    const candidateLines = normalized
      .split(/\r?\n/)
      .slice(0, 8)
      .map((line) =>
        line.trim().replace(/^(họ và tên|họ tên|full name|name)\s*[:\-]\s*/i, ''),
      )
      .filter(Boolean);

    const nameMatch = candidateLines.find(
      (line) =>
        /^[\p{L}]{2,}(?:\s+[\p{L}]{1,}){1,4}$/u.test(line) &&
        !/(engineer|developer|curriculum|vitae|software|resume|profile|kỹ sư|lập trình|backend|frontend|thông tin|liên hệ|designer|objective|education|experience)/i.test(
          line,
        ),
    );

    return {
      name: nameMatch || null,
      email: emailMatch ? emailMatch[0].toLowerCase() : null,
      phone: phoneMatch ? phoneMatch[0].replace(/[ .()-]/g, '') : null,
    };
  }

  /**
   * Build a standard PDF 1.4 binary embedding JPEG pages via /DCTDecode
   * and an invisible searchable text layer so pdf-parse and WF_04 can read it.
   */
  buildPdfFromPages(pages: PageImageInput[], extractedText: string): Buffer {
    const objects: Buffer[] = [];
    const addObject = (content: Buffer | string): number => {
      objects.push(typeof content === 'string' ? Buffer.from(content, 'latin1') : content);
      return objects.length;
    };

    // Reserve object 1 (Catalog) and object 2 (Pages) and object 3 (Font)
    addObject(''); // 1: Catalog
    addObject(''); // 2: Pages
    addObject(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ); // 3: Helvetica font

    const pageIds: number[] = [];
    const pageWidth = 595; // A4 width in pt
    const pageHeight = 842; // A4 height in pt
    const textChunks = this.splitTextForPdf(extractedText, pages.length);

    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      const isJpeg = this.isJpegBuffer(page.buffer);
      let imageObjId: number | null = null;
      let drawImageCmd = '';

      if (isJpeg) {
        const { width, height } = this.readJpegDimensions(page.buffer);
        const scale = Math.min(
          (pageWidth - 24) / Math.max(width, 1),
          (pageHeight - 24) / Math.max(height, 1),
        );
        const drawW = Math.round(width * scale);
        const drawH = Math.round(height * scale);
        const offsetX = Math.round((pageWidth - drawW) / 2);
        const offsetY = Math.round((pageHeight - drawH) / 2);

        const imgHeader = Buffer.from(
          `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.buffer.length} >>\nstream\n`,
          'latin1',
        );
        const imgFooter = Buffer.from('\nendstream', 'latin1');
        imageObjId = addObject(Buffer.concat([imgHeader, page.buffer, imgFooter]));
        drawImageCmd = `q ${drawW} 0 0 ${drawH} ${offsetX} ${offsetY} cm /Im0 Do Q\n`;
      }

      const pageText = textChunks[i] || '';
      const textCommands = this.buildPdfTextCommands(
        pageText,
        isJpeg ? 3 : 0, // 3 Tr = invisible searchable text over image; 0 Tr = visible text
      );

      const contentStream = `${drawImageCmd}${textCommands}`;
      const contentBytes = Buffer.from(contentStream, 'latin1');
      const contentObjId = addObject(
        Buffer.concat([
          Buffer.from(`<< /Length ${contentBytes.length} >>\nstream\n`, 'latin1'),
          contentBytes,
          Buffer.from('\nendstream', 'latin1'),
        ]),
      );

      const resources = imageObjId
        ? `<< /Font << /F1 3 0 R >> /XObject << /Im0 ${imageObjId} 0 R >> >>`
        : '<< /Font << /F1 3 0 R >> >>';

      const pageObjId = addObject(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources ${resources} /Contents ${contentObjId} 0 R >>`,
      );
      pageIds.push(pageObjId);
    }

    objects[0] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1');
    objects[1] = Buffer.from(
      `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`,
      'latin1',
    );

    const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n', 'latin1')];
    const offsets: number[] = [0];
    let currentOffset = parts[0].length;

    for (let i = 0; i < objects.length; i++) {
      offsets.push(currentOffset);
      const header = Buffer.from(`${i + 1} 0 obj\n`, 'latin1');
      const footer = Buffer.from('\nendobj\n', 'latin1');
      const chunk = Buffer.concat([header, objects[i], footer]);
      parts.push(chunk);
      currentOffset += chunk.length;
    }

    const xrefStart = currentOffset;
    const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
    for (let i = 1; i <= objects.length; i++) {
      xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    xrefLines.push(
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
    );
    parts.push(Buffer.from(xrefLines.join(''), 'latin1'));

    return Buffer.concat(parts);
  }

  private isJpegBuffer(buf: Buffer): boolean {
    return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }

  private readJpegDimensions(buf: Buffer): { width: number; height: number } {
    let offset = 2;
    while (offset + 8 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      // SOF0, SOF1, SOF2 markers carry dimensions
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const height = buf.readUInt16BE(offset + 5);
        const width = buf.readUInt16BE(offset + 7);
        if (width > 0 && height > 0) {
          return { width, height };
        }
      }
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01) {
        offset += 2;
        continue;
      }
      if (offset + 4 >= buf.length) break;
      const segLength = buf.readUInt16BE(offset + 2);
      if (segLength < 2) break;
      offset += 2 + segLength;
    }
    return { width: 1240, height: 1754 };
  }

  private splitTextForPdf(text: string, pageCount: number): string[] {
    const cleaned = String(text || '').trim();
    if (!cleaned) {
      return Array.from({ length: pageCount }, () => '');
    }
    if (pageCount <= 1) return [cleaned];
    const lines = cleaned.split(/\r?\n/);
    const perPage = Math.max(1, Math.ceil(lines.length / pageCount));
    const result: string[] = [];
    for (let i = 0; i < pageCount; i++) {
      result.push(lines.slice(i * perPage, (i + 1) * perPage).join('\n'));
    }
    return result;
  }

  private buildPdfTextCommands(text: string, renderMode: number): string {
    const safeAscii = this.toAsciiSafeText(text);
    if (!safeAscii) return '';
    const lines = safeAscii
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 60);

    if (lines.length === 0) return '';

    const escapedLines = lines.map((line) =>
      line
        .slice(0, 120)
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)'),
    );

    const commands = ['BT', '/F1 10 Tf', `${renderMode} Tr`, '36 800 Td', '13 TL'];
    for (let i = 0; i < escapedLines.length; i++) {
      commands.push(i === 0 ? `(${escapedLines[i]}) Tj` : `T* (${escapedLines[i]}) Tj`);
    }
    commands.push('ET\n');
    return commands.join('\n');
  }

  private toAsciiSafeText(input: string): string {
    return input
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^\x20-\x7E\r\n]/g, ' ')
      .trim();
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

  private cleanString(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') return null;
    return trimmed;
  }

  private cleanEmail(value: unknown): string | null {
    const str = this.cleanString(value);
    if (!str) return null;
    const match = str.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
    return match ? match[0].toLowerCase() : null;
  }

  private cleanPhone(value: unknown): string | null {
    const str = this.cleanString(value);
    if (!str) return null;
    const cleaned = str.replace(/[ .()-]/g, '');
    return /^(?:\+84|84|0)\d{8,10}$/.test(cleaned) ? cleaned : null;
  }
}
