import { describe, expect, it, vi } from 'vitest';
import { AiService, RECOMMENDED_OPEN_MODELS } from './ai.service.js';

describe('AiService (Open-source Local LLM & RAG Evaluation)', () => {
  const makeService = (overrides?: { embedModel?: string }) => {
    const prevEmbed = process.env.OLLAMA_EMBED_MODEL;
    if (overrides?.embedModel) {
      process.env.OLLAMA_EMBED_MODEL = overrides.embedModel;
    }
    const prismaMock: any = {
      knowledgeDocument: {
        count: vi.fn().mockResolvedValue(6),
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
      },
      knowledgeChunk: {
        count: vi.fn().mockResolvedValue(19),
        findFirst: vi.fn().mockResolvedValue({ embedding: new Array(768).fill(0.1) }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'c1',
            chunkIndex: 0,
            content: 'Chính sách tài trợ 100% lệ phí thi chứng chỉ AWS và CKA hàng năm.',
            embedding: [1, 0, 0],
            document: {
              sourceCode: 'KB-TRAINING-01',
              title: 'Khung năng lực & Đào tạo',
              category: 'TRAINING_MATRIX',
              audience: 'INTERNAL',
            },
          },
          {
            id: 'c2',
            chunkIndex: 0,
            content: 'Quy trình ứng tuyển và chấm điểm CV bằng Rubric có bằng chứng.',
            embedding: [0, 1, 0],
            document: {
              sourceCode: 'KB-RECRUIT-01',
              title: 'Quy trình tuyển dụng ATS',
              category: 'RECRUITMENT_PUBLIC',
              audience: 'PUBLIC',
            },
          },
        ]),
      },
      faqItem: {
        count: vi.fn().mockResolvedValue(9),
        findMany: vi.fn().mockResolvedValue([]),
      },
      aiActionProposal: {
        count: vi.fn().mockResolvedValue(2),
      },
    };
    const svc = new AiService(prismaMock);
    if (prevEmbed === undefined) delete process.env.OLLAMA_EMBED_MODEL;
    else process.env.OLLAMA_EMBED_MODEL = prevEmbed;
    return { svc, prismaMock };
  };

  it('exposes the 5 recommended Apache 2.0 / MIT open-source models', () => {
    const ids = RECOMMENDED_OPEN_MODELS.map((m) => m.id);
    expect(ids).toEqual([
      'Qwen3-4B',
      'Phi-4-mini-instruct',
      'BGE-M3',
      'multilingual-e5-base',
      'BGE-reranker-v2-m3',
    ]);
    for (const m of RECOMMENDED_OPEN_MODELS) {
      expect(['Apache 2.0', 'MIT']).toContain(m.license);
    }
  });

  it('strips Qwen3 <think> reasoning blocks before returning or parsing JSON', () => {
    const { svc } = makeService();
    const cleaned = (svc as any).stripThinkingTags(
      '<think>Suy luận nội bộ dài dòng...</think>\nCâu trả lời ngắn gọn [Nguồn: KB-TRAINING-01].',
    );
    expect(cleaned).toBe('Câu trả lời ngắn gọn [Nguồn: KB-TRAINING-01].');

    const json = (svc as any).extractJsonObject(
      '<think>kiểm tra schema</think>\n```json\n{"draftSubject":"OK","draftBody":"Hello"}\n```',
    );
    expect(json).toEqual({ draftSubject: 'OK', draftBody: 'Hello' });
  });

  it('applies E5 query:/passage: prefixes automatically when multilingual-e5 is configured', () => {
    const { svc: e5Svc } = makeService({ embedModel: 'multilingual-e5-base' });
    expect((e5Svc as any).formatForEmbedding('nghỉ phép năm', 'query')).toBe(
      'query: nghỉ phép năm',
    );
    expect((e5Svc as any).formatForEmbedding('Chính sách nghỉ phép', 'passage')).toBe(
      'passage: Chính sách nghỉ phép',
    );

    const { svc: bgeSvc } = makeService({ embedModel: 'bge-m3' });
    expect((bgeSvc as any).formatForEmbedding('nghỉ phép năm', 'query')).toBe(
      'nghỉ phép năm',
    );
  });

  it('reranks matching Vietnamese policy chunk above unrelated chunks even without live Ollama', async () => {
    const { svc } = makeService();
    vi.spyOn(svc as any, 'safeEmbedQuery').mockResolvedValue([]);
    const res = await svc.retrieveContext(
      'Chính sách tài trợ 100% lệ phí thi chứng chỉ AWS',
      'EMPLOYEE',
      undefined,
      2,
    );
    expect(res.citations[0]?.sourceCode).toBe('KB-TRAINING-01');
    expect(res.citations[0]?.score).toBeGreaterThan(res.citations[1]?.score ?? 0);
  });
});
