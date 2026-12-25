import { ChatOllama } from '@langchain/ollama';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { INITIAL_FAQS, INITIAL_KNOWLEDGE_DOCS } from '../ai.seed.js';

const logger = new Logger('LocalLlmJsonHelper');

export interface LocalLlmJsonResult<T> {
  data: T;
  usedLocalLlm: boolean;
  model: string;
}

export function stripThinkingTags(raw: string): string {
  return String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
}

export function extractCleanJson<T = Record<string, any>>(raw: string): T {
  const cleaned = stripThinkingTags(raw)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]) as T;
    }
    throw new Error('INVALID_LOCAL_LLM_JSON');
  }
}

export function sanitizeCorporateEmailText(text: string): string {
  return String(text || '')
    .replace(/\b(Thạc sĩ|Tiến sĩ|Giáo sư|PGS\.?\s*TS\.?)\s+/gi, '')
    .replace(/\[[^\]]{1,40}\]/g, 'bạn')
    .replace(/^Ghi chú:\s*/i, '[UpCareer] ')
    .replace(/Tôi viết thư này để\s*/gi, 'Phòng Nhân sự UpCareer gửi đến bạn thông tin nhằm ')
    .replace(/Tôi xin gửi bạn thông báo về\s*/gi, 'Phòng Nhân sự UpCareer cập nhật đến bạn về ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function invokeLocalLlmJson<T extends Record<string, any>>(
  systemPrompt: string,
  userPrompt: string,
  fallbackFactory: () => T,
  mergeResult?: (parsed: Partial<T>, fallback: T) => T,
): Promise<LocalLlmJsonResult<T>> {
  const fallback = fallbackFactory();
  const modelName = process.env.OLLAMA_LLM_MODEL || 'qwen2.5:3b';
  const baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';

  // Skip real network invocation during unit tests unless explicitly opted in
  if (process.env.VITEST && process.env.ALLOW_LIVE_OLLAMA_IN_TEST !== 'true') {
    return {
      data: fallback,
      usedLocalLlm: false,
      model: `${modelName} (Deterministic Fallback)`,
    };
  }

  try {
    const numPredict = Number(process.env.OLLAMA_JSON_NUM_PREDICT || 480);
    const numCtx = Number(process.env.OLLAMA_JSON_NUM_CTX || 3072);
    const jsonModel = new ChatOllama({
      baseUrl,
      model: modelName,
      temperature: 0,
      format: 'json',
      numPredict,
      numCtx,
    });

    const timeoutMs = Number(process.env.OLLAMA_JSON_TIMEOUT_MS || 120000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    try {
      response = await jsonModel.invoke(
        [new SystemMessage(systemPrompt), new HumanMessage(userPrompt)],
        { signal: controller.signal },
      );
    } catch (invokeErr: any) {
      if (
        controller.signal.aborted ||
        invokeErr?.name === 'AbortError' ||
        /abort/i.test(String(invokeErr?.message || ''))
      ) {
        throw new Error('OLLAMA_TIMEOUT');
      }
      throw invokeErr;
    } finally {
      clearTimeout(timer);
    }

    const rawText =
      typeof response.content === 'string'
        ? response.content
        : JSON.stringify(response.content);
    const parsed = extractCleanJson<Partial<T>>(rawText);

    const finalData = mergeResult
      ? mergeResult(parsed, fallback)
      : ({ ...fallback, ...parsed } as T);

    if (typeof (finalData as any).draftSubject === 'string') {
      (finalData as any).draftSubject = sanitizeCorporateEmailText(
        (finalData as any).draftSubject,
      );
    }
    if (typeof (finalData as any).draftBody === 'string') {
      (finalData as any).draftBody = sanitizeCorporateEmailText(
        (finalData as any).draftBody,
      );
    }

    return {
      data: finalData,
      usedLocalLlm: true,
      model: modelName,
    };
  } catch (err: any) {
    const reason = err?.message || String(err);
    const strictLocalLlm = process.env.STRICT_LOCAL_LLM !== 'false';
    if (strictLocalLlm) {
      logger.error(
        `Local LLM Ollama thất bại (${modelName} @ ${baseUrl}, STRICT_LOCAL_LLM=true): ${reason}`,
      );
      throw new ServiceUnavailableException(
        `Không thể gọi Local LLM Ollama (${modelName} tại ${baseUrl}): ${reason}. Vui lòng kiểm tra dịch vụ Ollama đã khởi chạy và tải đúng model.`,
      );
    }
    logger.warn(
      `Local LLM Ollama gặp sự cố (${modelName}, STRICT_LOCAL_LLM=false) — chuyển sang bản dự phòng bám quy chế: ${reason}`,
    );
    return {
      data: fallback,
      usedLocalLlm: false,
      model: `${modelName} (Policy Fallback)`,
    };
  }
}

/**
 * Đảm bảo toàn bộ 10 tài liệu quy chế và 28 FAQ chuẩn trong ai.seed.ts được đồng bộ
 * vào PostgreSQL (idempotent — chỉ thêm mới các mã chưa tồn tại, không ghi đè chỉnh sửa của HR).
 */
export async function syncSeedKnowledgeCorpus(
  prisma: PrismaService,
  reindexFn?: () => Promise<any>,
): Promise<{ docsAdded: number; faqsAdded: number }> {
  let docsAdded = 0;
  let faqsAdded = 0;

  for (const doc of INITIAL_KNOWLEDGE_DOCS) {
    const existing = await prisma.knowledgeDocument.findUnique({
      where: { sourceCode: doc.sourceCode },
      select: { id: true },
    });
    if (!existing) {
      const payload = {
        sourceCode: doc.sourceCode,
        title: doc.title,
        category: doc.category,
        audience: doc.audience,
        content: doc.content,
        createdBy: 'system-seed',
      };
      try {
        if (typeof prisma.knowledgeDocument.upsert === 'function') {
          await prisma.knowledgeDocument.upsert({
            where: { sourceCode: doc.sourceCode },
            update: {},
            create: payload,
          });
        } else {
          await prisma.knowledgeDocument.create({ data: payload });
        }
        docsAdded += 1;
      } catch (err: any) {
        if (err?.code !== 'P2002') throw err;
      }
    }
  }

  const existingFaqs = await prisma.faqItem.findMany({
    select: { question: true },
  });
  const existingQuestions = new Set(
    existingFaqs.map((f) => f.question.trim().toLowerCase()),
  );

  for (const faq of INITIAL_FAQS) {
    if (!existingQuestions.has(faq.question.trim().toLowerCase())) {
      await prisma.faqItem.create({
        data: {
          question: faq.question,
          answer: faq.answer,
          category: faq.category,
          audience: faq.audience,
          keywords: faq.keywords,
        },
      });
      faqsAdded += 1;
    }
  }

  if ((docsAdded > 0 || faqsAdded > 0) && reindexFn) {
    await reindexFn().catch((err) => {
      logger.warn(`Đồng bộ vector cho KB/FAQ mới gặp cảnh báo: ${err?.message || err}`);
    });
  }

  return { docsAdded, faqsAdded };
}
