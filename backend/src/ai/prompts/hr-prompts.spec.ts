import { describe, expect, it, vi } from 'vitest';
import { INITIAL_FAQS, INITIAL_KNOWLEDGE_DOCS } from '../ai.seed.js';
import {
  buildOnboardingPlanPrompt,
  buildPerformance360SummaryPrompt,
  buildTrainingSkillGapPrompt,
  extractCleanJson,
  invokeLocalLlmJson,
  syncSeedKnowledgeCorpus,
} from './index.js';

describe('KB Corpus, FAQs & Vietnamese Prompt Helpers (Task 2.1)', () => {
  it('seeds exactly 10 corporate policy documents including all 4 Phase-2 documents', () => {
    expect(INITIAL_KNOWLEDGE_DOCS).toHaveLength(10);
    const codes = INITIAL_KNOWLEDGE_DOCS.map((d) => d.sourceCode);
    expect(codes).toContain('KB-INTERVIEW-01');
    expect(codes).toContain('KB-ONBOARDING-02');
    expect(codes).toContain('KB-PERF-02');
    expect(codes).toContain('KB-SECURITY-01');
  });

  it('seeds 25-30 realistic FAQs split across PUBLIC, INTERNAL, and HR_ONLY audiences with zero technical jargon', () => {
    expect(INITIAL_FAQS.length).toBeGreaterThanOrEqual(25);
    expect(INITIAL_FAQS.length).toBeLessThanOrEqual(30);

    const audiences = new Set(INITIAL_FAQS.map((f) => f.audience));
    expect(audiences.has('PUBLIC')).toBe(true);
    expect(audiences.has('INTERNAL')).toBe(true);
    expect(audiences.has('HR_ONLY')).toBe(true);

    const legacyDevPattern =
      /Local LLM|LangChain|Ollama|Qwen2\.5|WF_0|WF_1|n8n|KB-TRAINING-01|\(\/onboarding\)|\(\/engagement\)/i;
    for (const doc of INITIAL_KNOWLEDGE_DOCS) {
      expect(legacyDevPattern.test(doc.title)).toBe(false);
      expect(legacyDevPattern.test(doc.content)).toBe(false);
    }
    for (const faq of INITIAL_FAQS) {
      expect(legacyDevPattern.test(faq.question)).toBe(false);
      expect(legacyDevPattern.test(faq.answer)).toBe(false);
    }
  });

  it('extracts clean JSON even when wrapped in <think> tags and markdown fences', () => {
    const raw =
      '<think>kiểm tra định dạng JSON</think>\n```json\n{"summary":"Lộ trình 30 ngày","tasks":[]}\n```';
    expect(extractCleanJson(raw)).toEqual({
      summary: 'Lộ trình 30 ngày',
      tasks: [],
    });
  });

  it('builds grounded Vietnamese prompts for Onboarding, Performance 360°, and Training', () => {
    const onboarding = buildOnboardingPlanPrompt({
      employeeName: 'Trần Anh Tân',
      employeeEmail: 'tan@upcareer.vn',
      roleTitle: 'Backend Engineer',
      department: 'Tech',
      startDate: '2026-12-26',
      kbContext: 'Cẩm nang Hội nhập',
    });
    expect(onboarding.systemPrompt).toContain('JSON');
    expect(onboarding.userPrompt).toContain('Trần Anh Tân');

    const perf = buildPerformance360SummaryPrompt({
      employeeName: 'Trần Anh Tân',
      employeeEmail: 'tan@upcareer.vn',
      department: 'Tech',
      period: '2026-Q4',
      kpiAveragePercent: 92,
      feedbackAverageScore: 4.5,
      weightedScorePercent: 91,
      ratingBand: 'Hạng A',
      kpisText: '- KPI 1',
      feedbacksText: '- Nhận xét 1',
      kbContext: 'Quy chế 360',
    });
    expect(perf.userPrompt).toContain('91%');

    const training = buildTrainingSkillGapPrompt({
      scopeLabel: 'Toàn công ty',
      gapsText: '- AWS: 2 -> 4',
      roiSummaryText: 'ROI 220%',
      kbContext: 'Khung năng lực',
    });
    expect(training.userPrompt).toContain('ROI 220%');
  });

  it('syncs missing KB docs and FAQs idempotently without duplicating existing items', async () => {
    const createdDocs: string[] = [];
    const createdFaqs: string[] = [];
    const prismaMock: any = {
      knowledgeDocument: {
        findUnique: vi.fn(({ where }) =>
          where.sourceCode === 'KB-RECRUIT-01' ? { id: 'existing' } : null,
        ),
        create: vi.fn(({ data }) => {
          createdDocs.push(data.sourceCode);
          return { id: data.sourceCode };
        }),
      },
      faqItem: {
        findMany: vi.fn().mockResolvedValue([
          { question: INITIAL_FAQS[0].question },
        ]),
        create: vi.fn(({ data }) => {
          createdFaqs.push(data.question);
          return { id: 'faq-new' };
        }),
      },
    };
    const reindexFn = vi.fn().mockResolvedValue({});
    const res = await syncSeedKnowledgeCorpus(prismaMock, reindexFn);
    expect(res.docsAdded).toBe(INITIAL_KNOWLEDGE_DOCS.length - 1);
    expect(res.faqsAdded).toBe(INITIAL_FAQS.length - 1);
    expect(reindexFn).toHaveBeenCalledTimes(1);
  });

  it('throws ServiceUnavailableException when STRICT_LOCAL_LLM is enabled and allows policy fallback when explicitly disabled', async () => {
    const prevAllow = process.env.ALLOW_LIVE_OLLAMA_IN_TEST;
    const prevUrl = process.env.OLLAMA_BASE_URL;
    const prevTimeout = process.env.OLLAMA_JSON_TIMEOUT_MS;
    const prevStrict = process.env.STRICT_LOCAL_LLM;
    process.env.ALLOW_LIVE_OLLAMA_IN_TEST = 'true';
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:19999';
    process.env.OLLAMA_JSON_TIMEOUT_MS = '1500';
    try {
      process.env.STRICT_LOCAL_LLM = 'true';
      await expect(
        invokeLocalLlmJson('sys', 'user', () => ({ ok: true })),
      ).rejects.toThrow(/Không thể gọi Local LLM Ollama/);

      process.env.STRICT_LOCAL_LLM = 'false';
      const fallbackRes = await invokeLocalLlmJson('sys', 'user', () => ({ ok: true }));
      expect(fallbackRes.usedLocalLlm).toBe(false);
      expect(fallbackRes.data).toEqual({ ok: true });
    } finally {
      if (prevAllow === undefined) delete process.env.ALLOW_LIVE_OLLAMA_IN_TEST;
      else process.env.ALLOW_LIVE_OLLAMA_IN_TEST = prevAllow;
      if (prevUrl === undefined) delete process.env.OLLAMA_BASE_URL;
      else process.env.OLLAMA_BASE_URL = prevUrl;
      if (prevTimeout === undefined) delete process.env.OLLAMA_JSON_TIMEOUT_MS;
      else process.env.OLLAMA_JSON_TIMEOUT_MS = prevTimeout;
      if (prevStrict === undefined) delete process.env.STRICT_LOCAL_LLM;
      else process.env.STRICT_LOCAL_LLM = prevStrict;
    }
  });
});
