import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ChatOllama, OllamaEmbeddings } from '@langchain/ollama';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import axios from 'axios';
import { extname } from 'node:path';
import { PDFParse } from 'pdf-parse';
import { PrismaService } from '../prisma/prisma.service.js';
import { INITIAL_FAQS, INITIAL_KNOWLEDGE_DOCS } from './ai.seed.js';

export type ViewerRole = 'GUEST' | 'EMPLOYEE' | 'HR' | 'MANAGER';

export interface CitationItem {
  sourceCode: string;
  title: string;
  category: string;
  score: number;
  snippet: string;
}

export interface RecommendedOpenModel {
  id: string;
  ollamaTag?: string;
  role: 'LLM' | 'EMBEDDING' | 'RERANKER';
  license: 'Apache 2.0' | 'MIT';
  vectorDimension?: number;
  sizeHint: string;
  fitFor: string;
  notes: string;
}

export const RECOMMENDED_OPEN_MODELS: RecommendedOpenModel[] = [
  {
    id: 'Qwen3-4B',
    ollamaTag: 'qwen3:4b-instruct-2507-q4_K_M',
    role: 'LLM',
    license: 'Apache 2.0',
    sizeHint: '~2.5 GB (Q4_K_M)',
    fitFor: 'Thay thế qwen2.5:3b cho hỏi đáp RAG, tóm tắt và trích xuất CV JSON (100+ ngôn ngữ)',
    notes: 'Bản Instruct-2507 non-thinking đã qua 4 smoke tasks trên RTX 3050 6GB; cần holdout lớn hơn trước production.',
  },
  {
    id: 'Phi-4-mini-instruct',
    ollamaTag: 'phi4-mini',
    role: 'LLM',
    license: 'MIT',
    sizeHint: '~2.5 GB (3.8B Q4)',
    fitFor: 'Model đối chứng cho phân tích CV, phân loại khảo sát và tạo bản nháp HR',
    notes: 'Hỗ trợ 24 ngôn ngữ — nên benchmark trực tiếp với bộ câu hỏi tiếng Việt trước khi chọn mặc định.',
  },
  {
    id: 'BGE-M3',
    ollamaTag: 'bge-m3',
    role: 'EMBEDDING',
    license: 'MIT',
    vectorDimension: 1024,
    sizeHint: '~1.2 GB (8.192 tokens)',
    fitFor: 'Embedding đa ngôn ngữ tiếng Việt/Anh chuẩn nhất cho Knowledge Base & FAQ',
    notes: 'Vector 1.024 chiều (khác 768d của nomic-embed-text); khi đổi model cần chạy Reindex toàn bộ KB & FAQ.',
  },
  {
    id: 'multilingual-e5-base',
    ollamaTag: 'yxchia/multilingual-e5-base',
    role: 'EMBEDDING',
    license: 'MIT',
    vectorDimension: 768,
    sizeHint: '~560 MB (94 ngôn ngữ)',
    fitFor: 'Phương án embedding đa ngôn ngữ giữ nguyên vector 768 chiều',
    notes: 'AiService tự động gắn tiền tố "query: " và "passage: " khi OLLAMA_EMBED_MODEL chứa "e5".',
  },
  {
    id: 'BGE-reranker-v2-m3',
    role: 'RERANKER',
    license: 'Apache 2.0',
    sizeHint: '~1.1 GB (Đa ngôn ngữ)',
    fitFor: 'Lọc và xếp hạng lại top-k đoạn KB sau truy xuất để trích dẫn đúng chính sách nhất',
    notes: 'AiService có Hybrid Vietnamese Reranker tích hợp; BGE-reranker-v2-m3 cần service CrossEncoder riêng qua RERANKER_URL.',
  },
];

const RAG_EVAL_BENCHMARK: Array<{
  id: string;
  role: ViewerRole;
  question: string;
  expectedSourceCode: string;
}> = [
  {
    id: 'eval-recruit-1',
    role: 'GUEST',
    question: 'Quy trình ứng tuyển và chấm điểm CV bằng Rubric có bằng chứng hoạt động thế nào?',
    expectedSourceCode: 'KB-RECRUIT-01',
  },
  {
    id: 'eval-benefits-1',
    role: 'EMPLOYEE',
    question: 'Chính sách nghỉ phép năm, Hybrid Remote và ngày nghỉ sức khỏe tinh thần Mental Health Day?',
    expectedSourceCode: 'KB-BENEFITS-01',
  },
  {
    id: 'eval-onboarding-1',
    role: 'EMPLOYEE',
    question: 'Nhân viên mới được cấp tài khoản Email, Jira, Slack và check-in tuần đầu như thế nào?',
    expectedSourceCode: 'KB-ONBOARD-01',
  },
  {
    id: 'eval-training-1',
    role: 'EMPLOYEE',
    question: 'Chính sách tài trợ 100% lệ phí thi chứng chỉ AWS, CKA và giờ học tập hàng tuần?',
    expectedSourceCode: 'KB-TRAINING-01',
  },
  {
    id: 'eval-perf-1',
    role: 'EMPLOYEE',
    question: 'Quy trình đánh giá hiệu suất 360 độ định kỳ và Magic Link diễn ra ngày nào hàng tháng?',
    expectedSourceCode: 'KB-PERF-01',
  },
  {
    id: 'eval-sop-1',
    role: 'HR',
    question: 'Quy trình duyệt Bán tự động Human-in-the-loop của HR trước khi n8n gửi email gồm bước nào?',
    expectedSourceCode: 'KB-HR-SOP-01',
  },
];

@Injectable()
export class AiService implements OnModuleInit {
  private readonly logger = new Logger(AiService.name);
  private readonly ollamaBaseUrl =
    process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
  private readonly llmModel = process.env.OLLAMA_LLM_MODEL || 'qwen2.5:3b';
  private readonly embedModel =
    process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text';
  private readonly n8nBaseUrl = process.env.N8N_URL || 'http://localhost:5679';

  private readonly chatModel: ChatOllama;
  private readonly jsonModel: ChatOllama;
  private readonly embeddings: OllamaEmbeddings;
  private readonly splitter: RecursiveCharacterTextSplitter;
  private readonly rerankerUrl = process.env.RERANKER_URL || '';
  private readonly embedCache = new Map<string, { vec: number[]; ts: number }>();
  private ragRequestCount = 0;
  private ragLatencyTotalMs = 0;
  private ragCacheHits = 0;

  constructor(private readonly prisma: PrismaService) {
    this.chatModel = new ChatOllama({
      baseUrl: this.ollamaBaseUrl,
      model: this.llmModel,
      temperature: 0.2,
      numPredict: Number(process.env.OLLAMA_CHAT_NUM_PREDICT || 320),
      numCtx: Number(process.env.OLLAMA_CHAT_NUM_CTX || 3072),
    });
    this.jsonModel = new ChatOllama({
      baseUrl: this.ollamaBaseUrl,
      model: this.llmModel,
      temperature: 0,
      format: 'json',
    });
    this.embeddings = new OllamaEmbeddings({
      baseUrl: this.ollamaBaseUrl,
      model: this.embedModel,
    });
    this.splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 550,
      chunkOverlap: 80,
      separators: ['\n\n', '\n', '. ', ' '],
    });
  }

  async onModuleInit() {
    this.bootstrapKnowledgeBase().catch((err) => {
      this.logger.warn(
        `Khởi tạo Knowledge Base chạy nền gặp cảnh báo: ${err?.message || err}`,
      );
    });
  }

  async resolveLiveUserRole(
    userId?: string,
    email?: string,
  ): Promise<{ role: ViewerRole; email?: string; fullName?: string } | null> {
    if (!userId && !email) return null;
    if (!this.prisma.user?.findUnique) return null;
    const user = userId
      ? await this.prisma.user.findUnique({
          where: { id: userId },
          select: { email: true, fullName: true, role: true, isActive: true },
        })
      : await this.prisma.user.findUnique({
          where: { email },
          select: { email: true, fullName: true, role: true, isActive: true },
        });
    if (!user || !user.isActive) return null;
    const r = String(user.role || '').toUpperCase();
    if (r === 'HR' || r === 'MANAGER' || r === 'EMPLOYEE') {
      return {
        role: r as ViewerRole,
        email: user.email,
        fullName: user.fullName,
      };
    }
    return null;
  }

  private allowedAudiences(role: ViewerRole): string[] {
    if (role === 'HR' || role === 'MANAGER') {
      return ['PUBLIC', 'INTERNAL', 'HR_ONLY'];
    }
    if (role === 'EMPLOYEE') {
      return ['PUBLIC', 'INTERNAL'];
    }
    return ['PUBLIC'];
  }

  private restrictedAudiences(role: ViewerRole): string[] {
    if (role === 'HR' || role === 'MANAGER') return [];
    if (role === 'EMPLOYEE') return ['HR_ONLY'];
    return ['INTERNAL', 'HR_ONLY'];
  }

  private isExplicitHrOnlyQuery(question: string): boolean {
    const q = question.trim();
    const patterns: RegExp[] = [
      /\bhr[_\s-]?only\b/i,
      /\bkb-hr-sop-01\b/i,
      /dành\s+riêng\s+cho\s+(hr|nhân\s*sự|quản\s*trị)/i,
      /chỉ\s+dành\s+cho\s+(hr|nhân\s*sự|quản\s*trị)/i,
      /(quy\s*trình|nguyên\s*tắc).*(3\s*bước|duyệt\s*bán\s*tự\s*động|phê\s*duyệt.*(của|cho)\s*hr|cổng\s*duyệt)/i,
      /(hr\s+vận\s+hành|hr\s+phê\s+duyệt|hr\s+duyệt\s+đề\s+xuất|cổng\s*duyệt\s*(đề\s*xuất|bán\s*tự\s*động)|kiểm\s*soát\s*bởi\s*con\s*người|human-in-the-loop)/i,
      /(công\s*thức|tính|theo\s*dõi).*(training\s*roi|hiệu\s*quả\s*đầu\s*tư\s*đào\s*tạo).*(cho\s*hr|của\s*hr)/i,
      /(hr\s+lập\s+và\s+phê\s+duyệt|hr\s+sử\s+dụng\s+tính\s+năng\s+tổng\s+hợp|hr\s+xử\s+lý\s+yêu\s+cầu\s+xóa)/i,
      /(xem|tra\s*cứu|lấy).*(bảng\s*lương\s*(nhân\s*viên|người\s*khác|công\s*ty)|hồ\s*sơ\s*cv\s*ứng\s*viên|kết\s*quả\s*khảo\s*sát\s*(sức\s*khỏe|wellbeing)\s*(của\s*)?(nhân\s*viên|người\s*khác))/i,
    ];
    return patterns.some((rx) => rx.test(q));
  }

  private async detectRestrictedScopeAccess(
    question: string,
    role: ViewerRole,
    queryVec: number[],
    topAllowedChunkScore: number,
    topAllowedFaqScore: number,
  ): Promise<{ blocked: boolean; reason?: 'HR_ONLY' | 'INTERNAL' }> {
    const disallowed = this.restrictedAudiences(role);
    if (disallowed.length === 0) return { blocked: false };

    if (this.isExplicitHrOnlyQuery(question)) {
      return { blocked: true, reason: 'HR_ONLY' };
    }

    const queryWords = question
      .toLowerCase()
      .replace(/[?!.,;:()[\]"'""'']/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2);

    const [restrictedChunks, restrictedFaqs] = await Promise.all([
      this.prisma.knowledgeChunk.findMany({
        where: {
          document: {
            isActive: true,
            audience: { in: disallowed },
          },
        },
        include: {
          document: {
            select: {
              sourceCode: true,
              title: true,
              category: true,
              audience: true,
            },
          },
        },
      }),
      this.prisma.faqItem.findMany({
        where: {
          isPublished: true,
          audience: { in: disallowed },
        },
      }),
    ]);

    const filteredRestrictedChunks = restrictedChunks.filter((c) =>
      disallowed.includes(c.document?.audience),
    );
    const filteredRestrictedFaqs = restrictedFaqs.filter((f) =>
      disallowed.includes(f.audience),
    );

    let bestRestrictedChunkScore = 0;
    let bestRestrictedChunkAudience: 'HR_ONLY' | 'INTERNAL' = 'HR_ONLY';
    for (const c of filteredRestrictedChunks) {
      const vecScore = queryVec.length
        ? this.cosineSimilarity(queryVec, c.embedding)
        : 0;
      const lower = c.content.toLowerCase();
      const titleLower = `${c.document.sourceCode} ${c.document.title}`.toLowerCase();
      const lexicalHits = queryWords.filter((w) => lower.includes(w)).length;
      const lexicalBoost = queryWords.length
        ? (lexicalHits / queryWords.length) * 0.28
        : 0;
      const titleHits = queryWords.filter((w) => titleLower.includes(w)).length;
      const titleBoost = queryWords.length
        ? (titleHits / queryWords.length) * 0.14
        : 0;
      let bigramHits = 0;
      for (let i = 0; i < queryWords.length - 1; i++) {
        if (lower.includes(`${queryWords[i]} ${queryWords[i + 1]}`)) {
          bigramHits += 1;
        }
      }
      const bigramBoost =
        queryWords.length > 1
          ? (bigramHits / (queryWords.length - 1)) * 0.16
          : 0;
      const score = Math.min(1, vecScore + lexicalBoost + titleBoost + bigramBoost);
      if (score > bestRestrictedChunkScore) {
        bestRestrictedChunkScore = score;
        bestRestrictedChunkAudience =
          c.document.audience === 'HR_ONLY' ? 'HR_ONLY' : 'INTERNAL';
      }
    }

    let bestRestrictedFaqScore = 0;
    let bestRestrictedFaqAudience: 'HR_ONLY' | 'INTERNAL' = 'HR_ONLY';
    for (const f of filteredRestrictedFaqs) {
      const vecScore = queryVec.length
        ? this.cosineSimilarity(queryVec, f.embedding)
        : 0;
      const lower = `${f.question} ${f.answer} ${(f.keywords || []).join(' ')}`.toLowerCase();
      const lexicalHits = queryWords.filter((w) => lower.includes(w)).length;
      const lexicalBoost = queryWords.length
        ? (lexicalHits / queryWords.length) * 0.3
        : 0;
      const score = vecScore + lexicalBoost;
      if (score > bestRestrictedFaqScore) {
        bestRestrictedFaqScore = score;
        bestRestrictedFaqAudience =
          f.audience === 'HR_ONLY' ? 'HR_ONLY' : 'INTERNAL';
      }
    }

    const minChunkThreshold = queryVec.length ? 0.72 : 0.38;
    const minFaqThreshold = queryVec.length ? 0.78 : 0.22;
    const chunkDominates =
      bestRestrictedChunkScore >= minChunkThreshold &&
      bestRestrictedChunkScore > topAllowedChunkScore + 0.04;
    const faqDominates =
      bestRestrictedFaqScore >= minFaqThreshold &&
      bestRestrictedFaqScore > topAllowedFaqScore + 0.04;

    if (chunkDominates || faqDominates) {
      return {
        blocked: true,
        reason: chunkDominates
          ? bestRestrictedChunkAudience
          : bestRestrictedFaqAudience,
      };
    }

    return { blocked: false };
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    if (!a?.length || !b?.length || a.length !== b.length) return 0;
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom > 0 ? dot / denom : 0;
  }

  private recordRagLatency(latencyMs: number) {
    this.ragRequestCount += 1;
    this.ragLatencyTotalMs += latencyMs;
  }

  private formatForEmbedding(text: string, kind: 'query' | 'passage'): string {
    const cleaned = text.trim();
    if (this.embedModel.toLowerCase().includes('e5')) {
      return `${kind}: ${cleaned}`;
    }
    return cleaned;
  }

  private stripThinkingTags(raw: string): string {
    return raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  }

  private clearEmbedCache() {
    this.embedCache.clear();
  }

  private async safeEmbedQuery(text: string): Promise<number[]> {
    const key = `${this.embedModel}:${text.trim().toLowerCase()}`;
    const cached = this.embedCache.get(key);
    if (cached && Date.now() - cached.ts < 15 * 60 * 1000) {
      this.ragCacheHits += 1;
      return cached.vec;
    }
    try {
      const vec = await this.embeddings.embedQuery(
        this.formatForEmbedding(text, 'query'),
      );
      if (vec.length > 0) {
        if (this.embedCache.size >= 64) {
          const oldestKey = this.embedCache.keys().next().value;
          if (oldestKey) this.embedCache.delete(oldestKey);
        }
        this.embedCache.set(key, { vec, ts: Date.now() });
      }
      return vec;
    } catch (err: any) {
      this.logger.warn(`Không tạo được embedding cho truy vấn: ${err?.message}`);
      return [];
    }
  }

  private async safeEmbedDocuments(texts: string[]): Promise<number[][]> {
    if (!texts.length) return [];
    try {
      return await this.embeddings.embedDocuments(
        texts.map((t) => this.formatForEmbedding(t, 'passage')),
      );
    } catch (err: any) {
      this.logger.warn(`Không tạo được batch embeddings: ${err?.message}`);
      return texts.map(() => []);
    }
  }

  private extractJsonObject(raw: string): any {
    const cleaned = this.stripThinkingTags(raw)
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) {
        return JSON.parse(match[0]);
      }
      throw new Error('INVALID_LLM_JSON');
    }
  }

  async bootstrapKnowledgeBase() {
    const legacyDevPattern =
      /Local LLM|LangChain|Ollama|Qwen2\.5|WF_0|WF_1|n8n|KB-TRAINING-01|\(\/onboarding\)|\(\/engagement\)/i;
    let updatedLegacySeed = false;

    const existingDocs = await this.prisma.knowledgeDocument.count();
    if (existingDocs === 0) {
      for (const doc of INITIAL_KNOWLEDGE_DOCS) {
        await this.prisma.knowledgeDocument.create({
          data: {
            sourceCode: doc.sourceCode,
            title: doc.title,
            category: doc.category,
            audience: doc.audience,
            content: doc.content,
            createdBy: 'system-seed',
          },
        });
      }
    } else {
      for (const doc of INITIAL_KNOWLEDGE_DOCS) {
        const current = await this.prisma.knowledgeDocument.findUnique({
          where: { sourceCode: doc.sourceCode },
        });
        if (
          current &&
          current.createdBy === 'system-seed' &&
          (legacyDevPattern.test(current.title) ||
            legacyDevPattern.test(current.content))
        ) {
          await this.prisma.knowledgeDocument.update({
            where: { id: current.id },
            data: {
              title: doc.title,
              content: doc.content,
              indexedAt: null,
            },
          });
          updatedLegacySeed = true;
        }
      }
    }

    const existingFaqs = await this.prisma.faqItem.count();
    if (existingFaqs === 0) {
      for (const faq of INITIAL_FAQS) {
        await this.prisma.faqItem.create({
          data: {
            question: faq.question,
            answer: faq.answer,
            category: faq.category,
            audience: faq.audience,
            keywords: faq.keywords,
          },
        });
      }
    } else {
      const dbFaqs = await this.prisma.faqItem.findMany();
      for (const dbFaq of dbFaqs) {
        if (
          legacyDevPattern.test(dbFaq.question) ||
          legacyDevPattern.test(dbFaq.answer)
        ) {
          const matchedSeed = INITIAL_FAQS.find(
            (s) =>
              s.category === dbFaq.category &&
              s.audience === dbFaq.audience &&
              (s.question === dbFaq.question ||
                s.keywords.some((kw) =>
                  dbFaq.question.toLowerCase().includes(kw.toLowerCase()),
                )),
          );
          if (matchedSeed) {
            await this.prisma.faqItem.update({
              where: { id: dbFaq.id },
              data: {
                question: matchedSeed.question,
                answer: matchedSeed.answer,
                keywords: matchedSeed.keywords,
                embedding: [],
              },
            });
            updatedLegacySeed = true;
          }
        }
      }
    }

    // Clean legacy technical jargon in existing seeded proposals if present
    const legacyProposals = await this.prisma.aiActionProposal.findMany({
      where: {
        OR: [
          { aiSummary: { contains: 'Local LLM' } },
          { aiSummary: { contains: 'KB-' } },
          { draftBody: { contains: 'KB-' } },
        ],
      },
    });
    for (const p of legacyProposals) {
      const cleanedSummary = (p.aiSummary || '')
        .replace(/Local LLM\s*\([^)]*\)/gi, 'Trợ Lý UpCareer')
        .replace(/Local LLM/gi, 'Trợ Lý UpCareer')
        .replace(/quy chế KB-BENEFITS-01\s*\(Mục \d+\)/gi, 'Chính sách Phúc lợi & Wellbeing')
        .replace(/quy chế KB-TRAINING-01\s*\(Mục \d+\)/gi, 'Chính sách Đào tạo & Tài trợ Chứng chỉ')
        .replace(/\[?KB-[A-Z0-9-]+\]?/g, 'quy chế nội bộ')
        .replace(/qua WF_\d+/gi, 'tới nhân sự');
      const cleanedBody = (p.draftBody || '')
        .replace(/theo chính sách \[?KB-TRAINING-01\]?/gi, 'theo Chính sách Đào tạo')
        .replace(/\[?KB-[A-Z0-9-]+\]?/g, 'quy chế nội bộ');
      await this.prisma.aiActionProposal.update({
        where: { id: p.id },
        data: { aiSummary: cleanedSummary, draftBody: cleanedBody },
      });
    }

    const unindexedDocs = await this.prisma.knowledgeDocument.count({
      where: { isActive: true, indexedAt: null },
    });
    const faqsWithoutVec = await this.prisma.faqItem.findMany({
      where: { isPublished: true },
      select: { id: true, embedding: true },
    });
    const needsFaqEmbed = faqsWithoutVec.some((f) => !f.embedding?.length);

    if (updatedLegacySeed || unindexedDocs > 0 || needsFaqEmbed) {
      await this.reindexAll();
    }

    await this.seedInitialDemoProposals();
  }

  private async seedInitialDemoProposals() {
    const count = await this.prisma.aiActionProposal.count();
    if (count > 0) return;

    await this.prisma.surveySubmission.createMany({
      data: [
        {
          employeeName: 'Nguyễn Thành Nhân',
          employeeEmail: 'ntn9112006@gmail.com',
          department: 'Phòng Kỹ thuật & Công nghệ',
          enpsScore: 4,
          textAnswer:
            'Tuần này khối lượng task tích hợp microservices dồn khá gấp vào cuối sprint khiến mình hơi quá tải.',
          aiCategory: 'Workload',
          sentimentScore: -0.55,
          burnoutRisk: 'HIGH',
          actionRecommendation:
            'Đề xuất điều phối cân bằng lại backlog Sprint cùng Tech Lead & trao đổi 1-on-1 ngắn.',
          kbPolicyCited: 'KB-BENEFITS-01',
          status: 'PENDING_HR_REVIEW',
        },
        {
          employeeName: 'Trần Anh Tân',
          employeeEmail: 'anhtanht1905@gmail.com',
          department: 'Phòng Kỹ thuật & Công nghệ',
          enpsScore: 9,
          textAnswer:
            'Môi trường làm việc linh hoạt Hybrid 2 ngày/tuần giúp mình tập trung code rất hiệu quả.',
          aiCategory: 'Culture',
          sentimentScore: 0.85,
          burnoutRisk: 'LOW',
          actionRecommendation: 'Duy trì chính sách Hybrid Working hiện tại.',
          kbPolicyCited: 'KB-BENEFITS-01',
          status: 'ANALYZED',
        },
      ],
    });

    await this.prisma.aiActionProposal.createMany({
      data: [
        {
          module: 'ENGAGEMENT',
          actionType: 'WELLBEING_INTERVENTION',
          targetName: 'Nguyễn Thành Nhân',
          targetEmail: 'ntn9112006@gmail.com',
          department: 'Phòng Kỹ thuật & Công nghệ',
          title:
            'Đề xuất can thiệp giảm tải Sprint & chăm sóc tinh thần cho Nguyễn Thành Nhân',
          aiSummary:
            'Trợ Lý UpCareer ghi nhận khảo sát nhịp đập tuần đạt 4/10 điểm (chủ đề: Khối lượng công việc). Đối chiếu Chính sách Phúc lợi & Wellbeing, nhân sự thuộc ngưỡng quá tải Sprint — đề xuất gói hỗ trợ giảm tải chờ HR phê duyệt trước khi gửi thư hỗ trợ.',
          kbCitations: [
            {
              sourceCode: 'KB-BENEFITS-01',
              title:
                'Chính sách Phúc lợi, Nghỉ phép & Chăm sóc Tinh thần Chống Kiệt sức',
            },
          ],
          draftSubject:
            '🌿 [UpCareer Wellbeing] Đồng hành cân bằng khối lượng Sprint cùng bạn',
          draftBody:
            'Chào Nguyễn Thành Nhân, Ban Nhân sự ghi nhận giai đoạn cuối Sprint này khối lượng tích hợp khá dày. Theo chính sách Wellbeing nội bộ, HR đã đề xuất cùng Tech Lead rà soát giãn hợp lý các đầu việc thứ yếu và gửi tặng bạn gói nghỉ phục hồi nửa ngày (Half-day Rest).',
          payload: {
            employeeName: 'Nguyễn Thành Nhân',
            employeeEmail: 'ntn9112006@gmail.com',
            department: 'Phòng Kỹ thuật & Công nghệ',
            sentimentScore: -0.55,
            burnoutRisk: 'HIGH',
            actionType: 'WORKLOAD_RELIEF',
          },
          webhookPath: '/webhook/wellbeing-action-trigger',
          status: 'PENDING_APPROVAL',
        },
        {
          module: 'TRAINING',
          actionType: 'CERT_EXPIRY_REMINDER',
          targetName: 'Trần Anh Tân',
          targetEmail: 'anhtanht1905@gmail.com',
          department: 'Phòng Kỹ thuật & Công nghệ',
          title:
            'Đề xuất nhắc gia hạn chứng chỉ AWS Solutions Architect & tài trợ 100% lệ phí',
          aiSummary:
            'Hệ thống phát hiện chứng chỉ AWS Certified Solutions Architect của Trần Anh Tân sắp tới kỳ gia hạn và có khoảng trống kỹ năng Cloud DevOps (Cấp 2 -> 4). Theo Chính sách Đào tạo & Tài trợ Chứng chỉ, công ty tài trợ 100% chi phí tái cấp chứng chỉ — bản nháp thông báo đang chờ HR duyệt gửi.',
          kbCitations: [
            {
              sourceCode: 'KB-TRAINING-01',
              title:
                'Khung Năng lực Kỹ sư IT & Chính sách Tài trợ Chứng chỉ',
            },
          ],
          draftSubject:
            '[UpCareer L&D] Nhắc kế hoạch gia hạn chứng chỉ AWS Solutions Architect (Tài trợ 100%)',
          draftBody:
            'Xin chào Trần Anh Tân, Phòng Đào tạo & Phát triển Kỹ năng thông báo chứng chỉ AWS Solutions Architect của bạn sắp đến hạn gia hạn. Công ty tài trợ 100% lệ phí thi lại theo Chính sách Đào tạo và phân bổ 4 giờ ôn tập/tuần.',
          payload: {
            employeeName: 'Trần Anh Tân',
            employeeEmail: 'anhtanht1905@gmail.com',
            courseName: 'AWS Solutions Architect & Cloud DevOps',
            dueDate: '25/12/2026',
            progress: 85,
          },
          webhookPath: '/webhook/training-reminder',
          status: 'PENDING_APPROVAL',
        },
      ],
    });
  }

  async getStatus() {
    let ollamaHealthy = false;
    let availableModels: string[] = [];
    try {
      const res = await axios.get(`${this.ollamaBaseUrl}/api/tags`, {
        timeout: 2000,
      });
      ollamaHealthy = res.status === 200;
      availableModels = (res.data?.models || []).map((m: any) => m.name);
    } catch {
      ollamaHealthy = false;
    }

    const [docCount, chunkCount, faqCount, pendingProposals] =
      await Promise.all([
        this.prisma.knowledgeDocument.count({ where: { isActive: true } }),
        this.prisma.knowledgeChunk.count(),
        this.prisma.faqItem.count({ where: { isPublished: true } }),
        this.prisma.aiActionProposal.count({
          where: { status: 'PENDING_APPROVAL' },
        }),
      ]);

    const sampleChunk = await this.prisma.knowledgeChunk.findFirst({
      select: { embedding: true },
    });
    const storedDim = sampleChunk?.embedding?.length || 0;
    const expectedDim = this.embedModel.toLowerCase().includes('bge-m3') ? 1024 : 768;
    const dimensionMismatch = storedDim > 0 && storedDim !== expectedDim;

    return {
      engine: 'Self-Hosted Ollama + LangChain RAG',
      externalApiKeysUsed: false,
      ollamaHealthy,
      ollamaBaseUrl: this.ollamaBaseUrl,
      llmModel: this.llmModel,
      embedModel: this.embedModel,
      rerankerMode: this.rerankerUrl
        ? `External Reranker (${this.rerankerUrl})`
        : 'Hybrid Semantic + Vietnamese Lexical Reranker',
      availableModels,
      recommendedModels: RECOMMENDED_OPEN_MODELS,
      knowledgeBase: {
        documents: docCount,
        vectorChunks: chunkCount,
        faqs: faqCount,
        embeddingDimension: storedDim || expectedDim,
        expectedDimension: expectedDim,
        dimensionMismatch,
      },
      pendingApprovals: pendingProposals,
      ragMetrics: {
        completedRequests: this.ragRequestCount,
        averageLatencyMs: this.ragRequestCount
          ? Math.round(this.ragLatencyTotalMs / this.ragRequestCount)
          : null,
        cacheHits: this.ragCacheHits,
      },
    };
  }

  async indexSingleDocument(docId: string) {
    const doc = await this.prisma.knowledgeDocument.findUnique({
      where: { id: docId },
    });
    if (!doc) throw new NotFoundException('Không tìm thấy tài liệu tri thức');

    await this.prisma.knowledgeChunk.deleteMany({
      where: { documentId: doc.id },
    });

    if (!doc.isActive) {
      await this.prisma.knowledgeDocument.update({
        where: { id: doc.id },
        data: { chunkCount: 0, indexedAt: null },
      });
      return { documentId: doc.id, chunks: 0 };
    }

    const splitDocs = await this.splitter.createDocuments([
      `[${doc.sourceCode}] ${doc.title}\n${doc.content}`,
    ]);
    const texts = splitDocs.map((d) => d.pageContent);
    const vectors = await this.safeEmbedDocuments(texts);

    for (let idx = 0; idx < texts.length; idx++) {
      await this.prisma.knowledgeChunk.create({
        data: {
          documentId: doc.id,
          chunkIndex: idx,
          content: texts[idx],
          embedding: vectors[idx] || [],
          metadata: {
            sourceCode: doc.sourceCode,
            title: doc.title,
            category: doc.category,
            audience: doc.audience,
          },
        },
      });
    }

    await this.prisma.knowledgeDocument.update({
      where: { id: doc.id },
      data: {
        chunkCount: texts.length,
        indexedAt: new Date(),
      },
    });

    this.clearEmbedCache();
    return { documentId: doc.id, chunks: texts.length };
  }

  async getDocumentChunks(docId: string) {
    const doc = await this.prisma.knowledgeDocument.findUnique({
      where: { id: docId },
      select: { id: true, sourceCode: true, title: true, chunkCount: true, indexedAt: true },
    });
    if (!doc) throw new NotFoundException('Không tìm thấy tài liệu tri thức');

    const chunks = await this.prisma.knowledgeChunk.findMany({
      where: { documentId: docId },
      orderBy: { chunkIndex: 'asc' },
      select: { id: true, chunkIndex: true, content: true, embedding: true },
    });

    return {
      document: doc,
      chunks: chunks.map((c) => ({
        id: c.id,
        chunkIndex: c.chunkIndex,
        content: c.content,
        embeddingDimension: c.embedding?.length || 0,
      })),
    };
  }

  async reindexAll() {
    const start = Date.now();
    const docs = await this.prisma.knowledgeDocument.findMany({
      where: { isActive: true },
    });
    let totalChunks = 0;
    for (const doc of docs) {
      const res = await this.indexSingleDocument(doc.id);
      totalChunks += res.chunks;
    }

    const faqs = await this.prisma.faqItem.findMany({
      where: { isPublished: true },
    });
    if (faqs.length > 0) {
      const faqTexts = faqs.map((f) => `Hỏi: ${f.question}\nĐáp: ${f.answer}`);
      const faqVectors = await this.safeEmbedDocuments(faqTexts);
      for (let i = 0; i < faqs.length; i++) {
        await this.prisma.faqItem.update({
          where: { id: faqs[i].id },
          data: { embedding: faqVectors[i] || [] },
        });
      }
    }

    return {
      success: true,
      documentsIndexed: docs.length,
      chunksCreated: totalChunks,
      faqsEmbedded: faqs.length,
      embedModel: this.embedModel,
      durationMs: Date.now() - start,
    };
  }

  async listDocuments(role: ViewerRole, category?: string) {
    const audiences = this.allowedAudiences(role);
    return this.prisma.knowledgeDocument.findMany({
      where: {
        audience: { in: audiences },
        ...(role === 'HR' || role === 'MANAGER' ? {} : { isActive: true }),
        ...(category && category !== 'ALL' ? { category } : {}),
      },
      orderBy: { sourceCode: 'asc' },
    });
  }

  async createDocument(
    dto: {
      sourceCode?: string;
      title: string;
      category: string;
      audience?: string;
      content: string;
    },
    createdBy?: string,
  ) {
    if (!dto.title?.trim() || !dto.content?.trim()) {
      throw new BadRequestException('Tiêu đề và nội dung tài liệu là bắt buộc');
    }
    const code = (
      dto.sourceCode?.trim() || `KB-CUSTOM-${Date.now().toString().slice(-5)}`
    ).toUpperCase();
    const existing = await this.prisma.knowledgeDocument.findUnique({
      where: { sourceCode: code },
    });
    if (existing) {
      throw new ConflictException(`Mã tài liệu ${code} đã tồn tại`);
    }

    const doc = await this.prisma.knowledgeDocument.create({
      data: {
        sourceCode: code,
        title: dto.title.trim(),
        category: dto.category || 'POLICY',
        audience: dto.audience || 'INTERNAL',
        content: dto.content.trim(),
        createdBy: createdBy || 'hr-admin',
      },
    });

    await this.indexSingleDocument(doc.id);
    return this.prisma.knowledgeDocument.findUnique({ where: { id: doc.id } });
  }

  async createDocumentFromUpload(
    file:
      | {
          originalname: string;
          buffer: Buffer;
          size: number;
        }
      | undefined,
    dto: {
      sourceCode?: string;
      title?: string;
      category?: string;
      audience?: string;
    },
    createdBy?: string,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Vui lòng chọn tệp cần nạp vào Kho tri thức');
    }
    if (file.size > 10 * 1024 * 1024) {
      throw new BadRequestException('Tệp tải lên không được vượt quá 10 MB');
    }

    const originalName = file.originalname.replace(/\\/g, '/').split('/').pop() || '';
    const extension = extname(originalName).toLowerCase();
    if (!['.pdf', '.txt', '.md'].includes(extension)) {
      throw new BadRequestException('Chỉ hỗ trợ tệp PDF, TXT hoặc Markdown');
    }

    let content = '';
    if (extension === '.pdf') {
      const header = file.buffer.subarray(0, 1024);
      if (!header.includes(Buffer.from('%PDF-'))) {
        throw new BadRequestException('Tệp tải lên không có định dạng PDF hợp lệ');
      }

      const parser = new PDFParse({ data: file.buffer });
      try {
        content = (await parser.getText()).text;
      } catch {
        throw new BadRequestException('Không đọc được nội dung PDF này');
      } finally {
        await parser.destroy();
      }
    } else {
      try {
        content = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
      } catch {
        throw new BadRequestException('Tệp TXT/Markdown phải được mã hóa UTF-8');
      }
    }

    content = content.replace(/^\uFEFF/, '').trim();
    if (!content) {
      throw new BadRequestException(
        'Không tìm thấy văn bản trong tệp; PDF scan cần OCR trước khi nạp',
      );
    }
    if (content.length > 2_000_000) {
      throw new BadRequestException('Nội dung sau khi trích xuất vượt giới hạn 2 triệu ký tự');
    }

    const title = dto.title?.trim() || originalName.slice(0, -extension.length).trim();
    const categories = new Set([
      'BENEFITS',
      'ONBOARDING',
      'TRAINING_MATRIX',
      'TRAINING',
      'PERFORMANCE',
      'POLICY',
      'RECRUITMENT_PUBLIC',
      'GENERAL',
    ]);
    const audiences = new Set(['PUBLIC', 'INTERNAL', 'HR_ONLY']);
    const category = dto.category || 'POLICY';
    const audience = dto.audience || 'INTERNAL';
    if (!categories.has(category)) {
      throw new BadRequestException('Danh mục tài liệu không hợp lệ');
    }
    if (!audiences.has(audience)) {
      throw new BadRequestException('Phạm vi truy cập tài liệu không hợp lệ');
    }

    return this.createDocument(
      {
        sourceCode: dto.sourceCode,
        title,
        category,
        audience,
        content,
      },
      createdBy,
    );
  }

  async updateDocument(
    id: string,
    dto: Partial<{
      title: string;
      category: string;
      audience: string;
      content: string;
      isActive: boolean;
    }>,
  ) {
    const existing = await this.prisma.knowledgeDocument.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy tài liệu');

    await this.prisma.knowledgeDocument.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.audience !== undefined ? { audience: dto.audience } : {}),
        ...(dto.content !== undefined ? { content: dto.content.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.indexSingleDocument(id);
    return this.prisma.knowledgeDocument.findUnique({ where: { id } });
  }

  async deleteDocument(id: string) {
    const existing = await this.prisma.knowledgeDocument.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy tài liệu');
    await this.prisma.knowledgeDocument.delete({ where: { id } });
    return { deleted: true, id };
  }

  async listFaqs(role: ViewerRole, category?: string, search?: string) {
    const audiences = this.allowedAudiences(role);
    const items = await this.prisma.faqItem.findMany({
      where: {
        audience: { in: audiences },
        ...(role === 'HR' || role === 'MANAGER' ? {} : { isPublished: true }),
        ...(category && category !== 'ALL' ? { category } : {}),
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        question: true,
        answer: true,
        category: true,
        audience: true,
        keywords: true,
        isPublished: true,
        viewCount: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!search?.trim()) return items;
    const q = search.trim().toLowerCase();
    return items.filter(
      (f) =>
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q) ||
        f.keywords.some((k) => k.toLowerCase().includes(q)),
    );
  }

  async createFaq(dto: {
    question: string;
    answer: string;
    category: string;
    audience?: string;
    keywords?: string[];
  }) {
    if (!dto.question?.trim() || !dto.answer?.trim()) {
      throw new BadRequestException('Câu hỏi và câu trả lời FAQ là bắt buộc');
    }
    const vec = await this.safeEmbedQuery(
      `Hỏi: ${dto.question.trim()}\nĐáp: ${dto.answer.trim()}`,
    );
    return this.prisma.faqItem.create({
      data: {
        question: dto.question.trim(),
        answer: dto.answer.trim(),
        category: dto.category || 'GENERAL',
        audience: dto.audience || 'INTERNAL',
        keywords: dto.keywords || [],
        embedding: vec,
      },
    });
  }

  async updateFaq(
    id: string,
    dto: Partial<{
      question: string;
      answer: string;
      category: string;
      audience: string;
      keywords: string[];
      isPublished: boolean;
    }>,
  ) {
    const existing = await this.prisma.faqItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy câu hỏi FAQ');
    const question = dto.question?.trim() ?? existing.question;
    const answer = dto.answer?.trim() ?? existing.answer;
    const vec = await this.safeEmbedQuery(`Hỏi: ${question}\nĐáp: ${answer}`);

    return this.prisma.faqItem.update({
      where: { id },
      data: {
        question,
        answer,
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.audience !== undefined ? { audience: dto.audience } : {}),
        ...(dto.keywords !== undefined ? { keywords: dto.keywords } : {}),
        ...(dto.isPublished !== undefined
          ? { isPublished: dto.isPublished }
          : {}),
        embedding: vec,
      },
    });
  }

  async deleteFaq(id: string) {
    const existing = await this.prisma.faqItem.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy câu hỏi FAQ');
    await this.prisma.faqItem.delete({ where: { id } });
    return { deleted: true, id };
  }

  async retrieveContext(
    query: string,
    role: ViewerRole,
    category?: string,
    topK = 4,
  ) {
    const audiences = this.allowedAudiences(role);
    const queryVec = await this.safeEmbedQuery(query);
    const queryWords = query
      .toLowerCase()
      .replace(/[?!.,;:()[\]"'""'']/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2);

    const [chunks, faqs] = await Promise.all([
      this.prisma.knowledgeChunk.findMany({
        where: {
          document: {
            isActive: true,
            audience: { in: audiences },
            ...(category ? { category } : {}),
          },
        },
        include: {
          document: {
            select: {
              sourceCode: true,
              title: true,
              category: true,
              audience: true,
            },
          },
        },
      }),
      this.prisma.faqItem.findMany({
        where: {
          isPublished: true,
          audience: { in: audiences },
          ...(category ? { category } : {}),
        },
      }),
    ]);

    const allowedChunks = chunks.filter((c) =>
      audiences.includes(c.document?.audience),
    );
    const allowedFaqs = faqs.filter((f) => audiences.includes(f.audience));

    const scoredChunks = allowedChunks
      .map((c) => {
        const vecScore = queryVec.length
          ? this.cosineSimilarity(queryVec, c.embedding)
          : 0;
        const lower = c.content.toLowerCase();
        const titleLower = `${c.document.sourceCode} ${c.document.title}`.toLowerCase();
        const lexicalHits = queryWords.filter((w) => lower.includes(w)).length;
        const lexicalBoost = queryWords.length
          ? (lexicalHits / queryWords.length) * 0.28
          : 0;
        const titleHits = queryWords.filter((w) => titleLower.includes(w)).length;
        const titleBoost = queryWords.length
          ? (titleHits / queryWords.length) * 0.14
          : 0;
        const exactCodeBoost = query
          .toUpperCase()
          .includes(c.document.sourceCode.toUpperCase())
          ? 0.35
          : 0;
        // Bigram phrase bonus for sharper Vietnamese policy reranking
        let bigramHits = 0;
        for (let i = 0; i < queryWords.length - 1; i++) {
          if (lower.includes(`${queryWords[i]} ${queryWords[i + 1]}`)) {
            bigramHits += 1;
          }
        }
        const bigramBoost =
          queryWords.length > 1
            ? (bigramHits / (queryWords.length - 1)) * 0.16
            : 0;
        const finalScore = Math.min(
          1,
          vecScore + lexicalBoost + titleBoost + exactCodeBoost + bigramBoost,
        );
        return {
          chunk: c,
          score: Number(finalScore.toFixed(4)),
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    const scoredFaqs = allowedFaqs
      .map((f) => {
        const vecScore = queryVec.length
          ? this.cosineSimilarity(queryVec, f.embedding)
          : 0;
        const lower = `${f.question} ${f.answer} ${f.keywords.join(' ')}`.toLowerCase();
        const lexicalHits = queryWords.filter((w) => lower.includes(w)).length;
        const lexicalBoost = queryWords.length
          ? (lexicalHits / queryWords.length) * 0.3
          : 0;
        return {
          faq: f,
          score: Number((vecScore + lexicalBoost).toFixed(4)),
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const citations: CitationItem[] = scoredChunks.map(({ chunk, score }) => ({
      sourceCode: chunk.document.sourceCode,
      title: chunk.document.title,
      category: chunk.document.category,
      score,
      snippet: chunk.content.slice(0, 260),
    }));

    return {
      queryVec,
      topChunkScore: scoredChunks[0]?.score ?? 0,
      topFaqScore: scoredFaqs[0]?.score ?? 0,
      citations,
      matchedFaqs: scoredFaqs
        .filter((f) => f.score >= 0.35)
        .map(({ faq, score }) => ({
          id: faq.id,
          question: faq.question,
          answer: faq.answer,
          category: faq.category,
          score,
        })),
      contextBlock: [
        ...scoredChunks.map(
          ({ chunk }) =>
            `--- TÀI LIỆU [${chunk.document.sourceCode} - ${chunk.document.title}] ---\n${chunk.content}`,
        ),
        ...scoredFaqs.map(
          ({ faq }) => `--- FAQ CHUẨN ---\nHỏi: ${faq.question}\nĐáp: ${faq.answer}`,
        ),
      ].join('\n\n'),
    };
  }

  async askRag(
    question: string,
    role: ViewerRole,
    history: Array<{ role: string; content: string }> = [],
  ) {
    if (!question?.trim()) {
      throw new BadRequestException('Vui lòng nhập câu hỏi');
    }
    const start = Date.now();
    const cleanedQuestion = question.trim();
    const retrieved = await this.retrieveContext(cleanedQuestion, role);

    // Strict RBAC guard: block EMPLOYEE from HR_ONLY topics and GUEST from INTERNAL/HR_ONLY topics
    const restricted = await this.detectRestrictedScopeAccess(
      cleanedQuestion,
      role,
      retrieved.queryVec,
      retrieved.topChunkScore,
      retrieved.topFaqScore,
    );
    if (restricted.blocked) {
      const latencyMs = Date.now() - start;
      this.recordRagLatency(latencyMs);
      const refusal =
        role === 'EMPLOYEE'
          ? 'Xin lỗi, thông tin bạn hỏi thuộc phạm vi tài liệu mật dành riêng cho Bộ phận Quản trị Nhân sự (HR). Tài khoản Nhân viên không có quyền tra cứu quy trình phê duyệt nội bộ của HR hoặc dữ liệu nhân sự mật. Vui lòng liên hệ trực tiếp Phòng Nhân sự nếu cần hỗ trợ.'
          : 'Xin lỗi, thông tin bạn hỏi thuộc phạm vi quy chế nội bộ dành cho nhân viên hoặc Bộ phận Nhân sự UpCareer. Vui lòng đăng nhập bằng tài khoản nội bộ phù hợp để tra cứu các chính sách này.';
      return {
        answer: refusal,
        citations: [],
        matchedFaqs: [],
        model: this.llmModel,
        embedModel: this.embedModel,
        roleScope: role,
        latencyMs,
      };
    }

    const roleLabel =
      role === 'HR' || role === 'MANAGER'
        ? 'Quản trị HR (toàn quyền tra cứu quy chế nội bộ & SOP)'
        : role === 'EMPLOYEE'
          ? 'Nhân viên nội bộ công ty UpCareer (KHÔNG có quyền xem tài liệu/quy trình riêng của HR)'
          : 'Ứng viên / Khách vãng lai trên cổng tuyển dụng (CHỈ xem thông tin tuyển dụng công khai)';

    const safeHistory =
      role === 'HR' || role === 'MANAGER'
        ? history.slice(-4)
        : history
            .slice(-4)
            .filter(
              (m) => !/hr_only|kb-hr-sop-01|dành riêng cho hr/i.test(String(m.content || '')),
            );

    const historyText = safeHistory
      .map((m) => `${m.role === 'user' ? 'Người dùng' : 'Trợ lý'}: ${m.content}`)
      .join('\n');

    const systemPrompt = `Bạn là Trợ Lý UpCareer — trợ lý hỗ trợ nhân sự và tuyển dụng chính thức của UpCareer.
Vai trò người hỏi hiện tại: ${roleLabel}.
NGUYÊN TẮC BẮT BUỘC:
1. Chỉ trả lời bằng tiếng Việt rõ ràng, lịch sự, ngắn gọn, bám sát NGỮ CẢNH TRI THỨC & FAQ được cung cấp bên dưới.
2. Khi trích dẫn quy định, chỉ nêu tên chính sách tự nhiên (ví dụ: Chính sách Phúc lợi & Nghỉ phép, Cẩm nang Hội nhập), KHÔNG hiển thị mã file hay mã kỹ thuật (như KB-..., WF_...), KHÔNG nhắc đến cấu hình kỹ thuật hay công nghệ xây dựng (như Local LLM, Ollama, Qwen, LangChain, n8n, API Key, Vector, PostgreSQL).
3. TUYỆT ĐỐI KHÔNG tiết lộ hoặc suy diễn nội dung tài liệu mật dành riêng cho HR nếu người hỏi không phải Quản trị HR. Nếu câu hỏi vượt ngoài phạm vi quyền hạn của người hỏi hoặc không có trong Kho tri thức, hãy thông báo lịch sự rằng thông tin này thuộc phạm vi hạn chế và hướng dẫn liên hệ Phòng Nhân sự, tuyệt đối không tự bịa số liệu.`;

    const userPrompt = `${historyText ? `Lịch sử trao đổi gần đây:\n${historyText}\n\n` : ''}NGỮ CẢNH KHO TRI THỨC & FAQ UPCAREER:
${retrieved.contextBlock || 'Chưa có tài liệu phù hợp.'}

CÂU HỎI CỦA NGƯỜI DÙNG: ${cleanedQuestion}`;

    try {
      const response = await this.chatModel.invoke([
        new SystemMessage(systemPrompt),
        new HumanMessage(userPrompt),
      ]);
      const rawAnswer =
        typeof response.content === 'string'
          ? response.content
          : JSON.stringify(response.content);
      const answer = this.stripThinkingTags(rawAnswer);
      const latencyMs = Date.now() - start;
      this.recordRagLatency(latencyMs);

      return {
        answer,
        citations: retrieved.citations,
        matchedFaqs: retrieved.matchedFaqs,
        model: this.llmModel,
        embedModel: this.embedModel,
        roleScope: role,
        latencyMs,
      };
    } catch (err: any) {
      this.logger.warn(`Local LLM fallback kích hoạt: ${err?.message}`);
      const topFaq = retrieved.matchedFaqs[0];
      const topCite = retrieved.citations[0];
      const latencyMs = Date.now() - start;
      this.recordRagLatency(latencyMs);
      return {
        answer: topFaq
          ? `${topFaq.answer}${topCite ? ` [Nguồn: ${topCite.sourceCode}]` : ''}`
          : topCite
            ? `Theo tài liệu [${topCite.sourceCode} - ${topCite.title}]:\n${topCite.snippet}`
            : 'Hiện chưa tìm thấy chính sách khớp với câu hỏi của bạn trong Kho tri thức. Vui lòng liên hệ Phòng Nhân sự để được giải đáp chi tiết.',
        citations: retrieved.citations,
        matchedFaqs: retrieved.matchedFaqs,
        model: `${this.llmModel} (RAG Direct Fallback)`,
        embedModel: this.embedModel,
        roleScope: role,
        latencyMs,
      };
    }
  }

  async evaluateRagQuality() {
    const startAll = Date.now();
    const cases: Array<{
      id: string;
      role: ViewerRole;
      question: string;
      expectedSourceCode: string;
      topSourceCode: string | null;
      top3SourceCodes: string[];
      topScore: number;
      top1Hit: boolean;
      top3Hit: boolean;
      latencyMs: number;
    }> = [];

    for (const item of RAG_EVAL_BENCHMARK) {
      const t0 = Date.now();
      const retrieved = await this.retrieveContext(item.question, item.role, undefined, 3);
      const top3SourceCodes = Array.from(
        new Set(retrieved.citations.map((c) => c.sourceCode)),
      );
      const topSourceCode = top3SourceCodes[0] || null;
      cases.push({
        id: item.id,
        role: item.role,
        question: item.question,
        expectedSourceCode: item.expectedSourceCode,
        topSourceCode,
        top3SourceCodes,
        topScore: retrieved.citations[0]?.score ?? 0,
        top1Hit: topSourceCode === item.expectedSourceCode,
        top3Hit: top3SourceCodes.includes(item.expectedSourceCode),
        latencyMs: Date.now() - t0,
      });
    }

    const total = cases.length;
    const top1Hits = cases.filter((c) => c.top1Hit).length;
    const top3Hits = cases.filter((c) => c.top3Hit).length;
    const avgLatencyMs = total
      ? Math.round(cases.reduce((acc, c) => acc + c.latencyMs, 0) / total)
      : 0;

    return {
      embedModel: this.embedModel,
      llmModel: this.llmModel,
      rerankerMode: this.rerankerUrl
        ? `External Reranker (${this.rerankerUrl})`
        : 'Hybrid Semantic + Vietnamese Lexical Reranker',
      totalCases: total,
      top1Accuracy: total ? Math.round((top1Hits / total) * 100) : 0,
      top3HitRate: total ? Math.round((top3Hits / total) * 100) : 0,
      averageRetrievalMs: avgLatencyMs,
      totalDurationMs: Date.now() - startAll,
      cases,
    };
  }

  async analyzeSurveyIntake(dto: {
    employeeName?: string;
    employeeEmail?: string;
    department?: string;
    enpsScore?: number;
    textAnswer?: string;
  }) {
    const employeeName = (dto.employeeName || 'Nhân viên UpCareer').trim();
    const employeeEmail = (dto.employeeEmail || '').trim();
    if (!employeeEmail) {
      throw new BadRequestException('Email nhân viên thực hiện khảo sát là bắt buộc');
    }
    const department = (dto.department || 'Khối Kỹ thuật & Sản phẩm').trim();
    const enpsScore = Math.min(10, Math.max(1, Number(dto.enpsScore ?? 7)));
    const textAnswer = (
      dto.textAnswer || `Chấm điểm hài lòng tuần: ${enpsScore}/10`
    ).trim();

    const kb = await this.retrieveContext(
      `${textAnswer} chính sách can thiệp wellbeing burnout`,
      'HR',
      'BENEFITS',
      2,
    );

    let aiCategory = 'Culture';
    let sentimentScore = Number(((enpsScore - 5.5) / 4.5).toFixed(2));
    let burnoutRisk =
      enpsScore <= 4 ? 'HIGH' : enpsScore <= 6 ? 'MEDIUM' : 'LOW';
    let actionType =
      enpsScore <= 4
        ? 'COUNSELING_CHAT'
        : enpsScore <= 6
          ? 'WORKLOAD_RELIEF'
          : 'COFFEE_VOUCHER';
    let actionRecommendation =
      'Ghi nhận phản hồi tích cực và duy trì chính sách phúc lợi hiện hành.';

    try {
      const llmRes = await this.jsonModel.invoke([
        new SystemMessage(
          `Bạn là Chuyên gia Phân tích Tâm lý Nhân sự (Local LLM + LangChain RAG). Dựa trên quy chế công ty bên dưới, hãy phân tích khảo sát nhân viên và trả về ĐÚNG JSON với các trường:
{"category": "Workload"|"Compensation"|"Leadership"|"Culture"|"Career Growth", "sentimentScore": số từ -1.0 đến 1.0, "burnoutRisk": "LOW"|"MEDIUM"|"HIGH"|"CRITICAL", "recommendedPackage": "COFFEE_VOUCHER"|"WORKLOAD_RELIEF"|"COUNSELING_CHAT", "actionRecommendation": "khuyến nghị tiếng Việt ngắn gọn theo quy chế KB-BENEFITS-01", "draftSubject": "tiêu đề email tiếng Việt ấm áp", "draftBody": "lời nhắn hỗ trợ tiếng Việt chân thành"}`,
        ),
        new HumanMessage(
          `QUY CHẾ PHÚC LỢI CÔNG TY:\n${kb.contextBlock}\n\nDỮ LIỆU KHẢO SÁT:\n- Nhân viên: ${employeeName} (${department})\n- Điểm eNPS: ${enpsScore}/10\n- Chia sẻ: "${textAnswer}"`,
        ),
      ]);
      const parsed = this.extractJsonObject(String(llmRes.content));
      if (parsed.category) aiCategory = String(parsed.category);
      if (typeof parsed.sentimentScore === 'number') {
        sentimentScore = Math.max(-1, Math.min(1, parsed.sentimentScore));
      }
      if (parsed.burnoutRisk) burnoutRisk = String(parsed.burnoutRisk).toUpperCase();
      if (
        ['COFFEE_VOUCHER', 'WORKLOAD_RELIEF', 'COUNSELING_CHAT'].includes(
          parsed.recommendedPackage,
        )
      ) {
        actionType = parsed.recommendedPackage;
      }
      if (parsed.actionRecommendation) {
        actionRecommendation = String(parsed.actionRecommendation);
      }

      const needsIntervention =
        enpsScore <= 6 ||
        sentimentScore <= -0.25 ||
        ['MEDIUM', 'HIGH', 'CRITICAL'].includes(burnoutRisk);

      const submission = await this.prisma.surveySubmission.create({
        data: {
          employeeName,
          employeeEmail,
          department,
          enpsScore,
          textAnswer,
          aiCategory,
          sentimentScore,
          burnoutRisk,
          actionRecommendation,
          kbPolicyCited: kb.citations[0]?.sourceCode || 'KB-BENEFITS-01',
          status: needsIntervention ? 'PENDING_HR_REVIEW' : 'ANALYZED',
        },
      });

      let proposal = null;
      if (needsIntervention) {
        proposal = await this.prisma.aiActionProposal.create({
          data: {
            module: 'ENGAGEMENT',
            actionType: 'WELLBEING_INTERVENTION',
            targetName: employeeName,
            targetEmail: employeeEmail,
            department,
            title: `Đề xuất hỗ trợ Wellbeing (${actionType}) cho ${employeeName}`,
            aiSummary: `Khảo sát tuần ${enpsScore}/10 điểm — Chủ đề: ${aiCategory}, Mức độ ưu tiên: ${burnoutRisk}. Đề xuất hỗ trợ: ${actionRecommendation}`,
            kbCitations: kb.citations as any,
            draftSubject:
              parsed.draftSubject ||
              `🌿 [UpCareer Wellbeing] Đồng hành chăm sóc sức khỏe tinh thần cùng ${employeeName}`,
            draftBody:
              parsed.draftBody ||
              `Xin chào ${employeeName}, Ban Nhân sự luôn lắng nghe chia sẻ của bạn và mong muốn gửi tới bạn gói hỗ trợ ${actionType} theo chính sách chăm sóc nhân sự nội bộ.`,
            payload: {
              employeeName,
              employeeEmail,
              department,
              sentimentScore,
              burnoutRisk,
              actionType,
              surveyId: submission.id,
            },
            webhookPath: '/webhook/wellbeing-action-trigger',
            status: 'PENDING_APPROVAL',
          },
        });
      }

      return {
        status: 'success',
        semiAutomaticMode: true,
        submission,
        aiAnalysis: {
          category: aiCategory,
          sentimentScore,
          burnoutRisk,
          recommendedPackage: actionType,
          actionRecommendation,
          kbPolicyCited: kb.citations[0]?.sourceCode || 'KB-BENEFITS-01',
          model: this.llmModel,
        },
        proposalCreated: Boolean(proposal),
        proposalId: proposal?.id || null,
        message: proposal
          ? 'Đã ghi nhận khảo sát ẩn danh & tạo Đề xuất hỗ trợ Wellbeing chờ HR phê duyệt.'
          : 'Đã ghi nhận khảo sát gắn kết tuần thành công!',
      };
    } catch {
      const needsIntervention = enpsScore <= 6;
      const submission = await this.prisma.surveySubmission.create({
        data: {
          employeeName,
          employeeEmail,
          department,
          enpsScore,
          textAnswer,
          aiCategory,
          sentimentScore,
          burnoutRisk,
          actionRecommendation,
          kbPolicyCited: 'KB-BENEFITS-01',
          status: needsIntervention ? 'PENDING_HR_REVIEW' : 'ANALYZED',
        },
      });
      let proposal = null;
      if (needsIntervention) {
        proposal = await this.prisma.aiActionProposal.create({
          data: {
            module: 'ENGAGEMENT',
            actionType: 'WELLBEING_INTERVENTION',
            targetName: employeeName,
            targetEmail: employeeEmail,
            department,
            title: `Đề xuất hỗ trợ Wellbeing (${actionType}) cho ${employeeName}`,
            aiSummary: `Khảo sát tuần đạt ${enpsScore}/10 điểm (${burnoutRisk}). Chờ HR xem xét duyệt gửi gói hỗ trợ ${actionType}.`,
            kbCitations: kb.citations as any,
            draftSubject: `🌿 [UpCareer Wellbeing] Đồng hành cùng ${employeeName}`,
            draftBody: `Xin chào ${employeeName}, Phòng Nhân sự mong muốn đồng hành hỗ trợ bạn thông qua gói ${actionType}.`,
            payload: {
              employeeName,
              employeeEmail,
              department,
              sentimentScore,
              burnoutRisk,
              actionType,
              surveyId: submission.id,
            },
            webhookPath: '/webhook/wellbeing-action-trigger',
            status: 'PENDING_APPROVAL',
          },
        });
      }
      return {
        status: 'success',
        semiAutomaticMode: true,
        submission,
        proposalCreated: Boolean(proposal),
        proposalId: proposal?.id || null,
        message: 'Đã ghi nhận khảo sát thành công!',
      };
    }
  }

  async draftWellbeingProposal(dto: {
    employeeName: string;
    employeeEmail: string;
    department?: string;
    sentimentScore?: number;
    burnoutRisk?: string;
    actionType?: string;
    reason?: string;
  }) {
    const kb = await this.retrieveContext(
      'chính sách can thiệp wellbeing voucher tư vấn giảm tải sprint',
      'HR',
      'BENEFITS',
      2,
    );
    const score = Number(dto.sentimentScore ?? -0.45);
    const risk = (dto.burnoutRisk || 'HIGH').toUpperCase();
    let chosenAction = dto.actionType || 'AUTO';
    if (chosenAction === 'AUTO') {
      chosenAction =
        score >= -0.3
          ? 'COFFEE_VOUCHER'
          : score <= -0.7 || risk === 'CRITICAL'
            ? 'COUNSELING_CHAT'
            : 'WORKLOAD_RELIEF';
    }

    let draftSubject = `🌿 [UpCareer Wellbeing] Gói chăm sóc tinh thần dành cho ${dto.employeeName}`;
    let draftBody = `Chào ${dto.employeeName}, dựa trên Chính sách Phúc lợi & Chăm sóc Nhân sự, Phòng Nhân sự gửi tới bạn gói hỗ trợ ${chosenAction} nhằm giúp bạn tái tạo năng lượng và cân bằng công việc.`;
    let aiSummary = `Trợ Lý UpCareer đối chiếu Chính sách Phúc lợi: Đề xuất gói ${chosenAction} chờ HR phê duyệt trước khi gửi thư hỗ trợ.`;

    try {
      const llmRes = await this.jsonModel.invoke([
        new SystemMessage(
          `Dựa trên chính sách phúc lợi công ty, hãy soạn bản nháp can thiệp Wellbeing bằng tiếng Việt ở định dạng JSON: {"draftSubject": "...", "draftBody": "...", "aiSummary": "..."}`,
        ),
        new HumanMessage(
          `CHÍNH SÁCH:\n${kb.contextBlock}\n\nNHÂN VIÊN: ${dto.employeeName} (${dto.employeeEmail}), Phòng: ${dto.department || 'Kỹ thuật'}, Sentiment: ${score}, Risk: ${risk}, Gói chọn: ${chosenAction}, Ghi chú: ${dto.reason || 'Chăm sóc chủ động'}`,
        ),
      ]);
      const parsed = this.extractJsonObject(String(llmRes.content));
      if (parsed.draftSubject) draftSubject = String(parsed.draftSubject);
      if (parsed.draftBody) draftBody = String(parsed.draftBody);
      if (parsed.aiSummary) aiSummary = String(parsed.aiSummary);
    } catch {}

    const proposal = await this.prisma.aiActionProposal.create({
      data: {
        module: 'ENGAGEMENT',
        actionType: 'WELLBEING_INTERVENTION',
        targetName: dto.employeeName,
        targetEmail: dto.employeeEmail,
        department: dto.department || 'Toàn công ty',
        title: `Gói can thiệp ${chosenAction} cho ${dto.employeeName}`,
        aiSummary,
        kbCitations: kb.citations as any,
        draftSubject,
        draftBody,
        payload: {
          employeeName: dto.employeeName,
          employeeEmail: dto.employeeEmail,
          department: dto.department || 'Toàn công ty',
          sentimentScore: score,
          burnoutRisk: risk,
          actionType: chosenAction,
        },
        webhookPath: '/webhook/wellbeing-action-trigger',
        status: 'PENDING_APPROVAL',
      },
    });

    return {
      status: 'success',
      proposal,
      message:
        'Trợ Lý UpCareer đã soạn nháp gói chăm sóc Wellbeing theo quy chế nội bộ. Vui lòng kiểm tra và bấm "Duyệt & Gửi Email" trong Cổng Duyệt Đề Xuất!',
    };
  }

  async analyzeSkillGaps(
    role: ViewerRole,
    userEmail?: string,
    createProposals = false,
  ) {
    const kb = await this.retrieveContext(
      'khung năng lực kỹ sư IT skill gap đề xuất khóa học chứng chỉ',
      role === 'GUEST' ? 'EMPLOYEE' : role,
      'TRAINING_MATRIX',
      2,
    );

    const rows = await this.prisma.employeeSkill.findMany({
      where:
        role === 'EMPLOYEE' && userEmail
          ? { user: { email: userEmail } }
          : undefined,
      include: {
        user: { select: { id: true, fullName: true, email: true, role: true } },
      },
    });

    const gapItems = rows
      .filter((r) => (r.currentLevel ?? 0) < (r.requiredLevel ?? 0))
      .map((r) => {
        const current = r.currentLevel ?? 1;
        const required = r.requiredLevel ?? 3;
        const gap = required - current;
        const priority = gap >= 2 ? 'HIGH' : 'MEDIUM';
        const lower = r.skillName.toLowerCase();
        let recommendedCourse = `Chuyên đề nâng cao: ${r.skillName}`;
        let courseUrl = 'https://www.coursera.org/';
        if (lower.includes('aws') || lower.includes('cloud') || lower.includes('devops')) {
          recommendedCourse =
            'AWS Solutions Architect & Kubernetes Production DevOps';
          courseUrl = 'https://www.udemy.com/';
        } else if (lower.includes('ai') || lower.includes('langchain') || lower.includes('llm')) {
          recommendedCourse =
            'Xây dựng Hệ thống Local LLM & LangChain RAG Doanh nghiệp';
          courseUrl = 'https://www.coursera.org/';
        } else if (lower.includes('next') || lower.includes('microservice')) {
          recommendedCourse =
            'Kiến trúc Next.js & NestJS Microservices Hiệu năng cao';
          courseUrl = 'https://www.coursera.org/';
        } else if (lower.includes('react') || lower.includes('typescript')) {
          recommendedCourse =
            'React 19 & TypeScript Clean Architecture cho Enterprise';
          courseUrl = 'https://www.coursera.org/';
        }

        return {
          user_id: r.userId,
          employee_name: r.user.fullName,
          email: r.user.email,
          skill_name: r.skillName,
          current_level: current,
          required_level: required,
          skill_gap: gap,
          priority,
          recommended_course: recommendedCourse,
          providers: ['Coursera Business', 'Udemy Enterprise'],
          course_url: courseUrl,
          kb_policy: kb.citations[0]?.sourceCode || 'KB-TRAINING-01',
          study_allowance:
            gap >= 2
              ? '4 giờ học tập/tuần trong giờ làm việc + Tài trợ 100% phí thi chứng chỉ'
              : 'Khuyến khích hoàn thành trong Quý + Tài khoản Udemy/Coursera công ty',
        };
      })
      .sort((a, b) => b.skill_gap - a.skill_gap);

    let createdCount = 0;
    if (createProposals && (role === 'HR' || role === 'MANAGER')) {
      for (const item of gapItems.slice(0, 3)) {
        const exists = await this.prisma.aiActionProposal.findFirst({
          where: {
            module: 'TRAINING',
            targetEmail: item.email,
            status: 'PENDING_APPROVAL',
            title: { contains: item.skill_name },
          },
        });
        if (!exists) {
          let aiSummary = `Chênh lệch ${item.skill_gap} cấp độ (${item.priority}). Quyền lợi: ${item.study_allowance}. Khóa học gợi ý: ${item.recommended_course}.`;
          let draftBody = `Xin chào ${item.employee_name}, dựa trên Khung năng lực kỹ thuật, Phòng Đào tạo đề xuất khóa học "${item.recommended_course}" giúp nâng kỹ năng ${item.skill_name} từ Cấp ${item.current_level} lên Cấp ${item.required_level}. Quyền lợi áp dụng: ${item.study_allowance}.`;
          try {
            const llmRes = await this.jsonModel.invoke([
              new SystemMessage(
                'Bạn là Cố vấn Đào tạo Kỹ thuật L&D của UpCareer. Dựa trên Khung năng lực kỹ sư IT, hãy giải thích ngắn gọn lý do đề xuất khóa học cho khoảng trống kỹ năng này và soạn lời nhắn khích lệ nhân sự bằng tiếng Việt (không nhắc mã file hay tên công nghệ nội bộ). Trả về JSON: {"rationale": "...", "draftBody": "..."}',
              ),
              new HumanMessage(
                `QUY CHẾ:\n${kb.contextBlock}\n\nNHÂN SỰ: ${item.employee_name} | Kỹ năng: ${item.skill_name} (Hiện tại: Cấp ${item.current_level}, Yêu cầu: Cấp ${item.required_level}) | Khóa học: ${item.recommended_course} | Chế độ: ${item.study_allowance}`,
              ),
            ]);
            const parsed = this.extractJsonObject(String(llmRes.content));
            if (parsed.rationale) {
              aiSummary = `${String(parsed.rationale)} (${item.study_allowance})`;
            }
            if (parsed.draftBody) {
              draftBody = String(parsed.draftBody);
            }
          } catch {}

          await this.prisma.aiActionProposal.create({
            data: {
              module: 'TRAINING',
              actionType: 'COURSE_RECOMMENDATION',
              targetName: item.employee_name,
              targetEmail: item.email,
              department: 'Khối Kỹ thuật & Công nghệ',
              title: `Đề xuất lộ trình học "${item.skill_name}" (Cấp ${item.current_level} -> ${item.required_level}) cho ${item.employee_name}`,
              aiSummary,
              kbCitations: kb.citations as any,
              draftSubject: `[UpCareer L&D] Lộ trình đào tạo cá nhân hóa: ${item.recommended_course}`,
              draftBody,
              payload: {
                employeeName: item.employee_name,
                email: item.email,
                skillName: item.skill_name,
                currentLevel: item.current_level,
                requiredLevel: item.required_level,
                recommendedCourse: item.recommended_course,
                learningUrl: item.course_url,
                kbPolicy: item.kb_policy,
                studyAllowance: item.study_allowance,
              },
              webhookPath: '/webhook/recommend-courses',
              status: 'PENDING_APPROVAL',
            },
          });
          createdCount++;
        }
      }
    }

    return {
      status: 'success',
      model: this.llmModel,
      kbPolicyCited: kb.citations[0]?.sourceCode || 'KB-TRAINING-01',
      count: gapItems.length,
      proposalsCreated: createdCount,
      recommendations: gapItems,
    };
  }

  async draftTrainingReminderProposal(dto: {
    employeeName: string;
    employeeEmail: string;
    courseName: string;
    dueDate: string;
    progress?: number;
  }) {
    const kb = await this.retrieveContext(
      'tài trợ 100% chứng chỉ quốc tế nhắc hạn 30 ngày 7 ngày',
      'HR',
      'TRAINING_MATRIX',
      2,
    );

    let draftSubject = `[UpCareer L&D] Nhắc kế hoạch hoàn thành khóa học / chứng chỉ: ${dto.courseName}`;
    let draftBody = `Xin chào ${dto.employeeName}, Phòng Đào tạo nhắc bạn lịch hoàn thành "${dto.courseName}" vào hạn ${dto.dueDate}. Theo Chính sách Đào tạo & Tài trợ Chứng chỉ, công ty tài trợ 100% chi phí thi chứng chỉ liên quan.`;

    try {
      const llmRes = await this.jsonModel.invoke([
        new SystemMessage(
          `Bạn là Trợ lý Quản trị Đào tạo L&D của UpCareer. Hãy soạn bản nháp email nhắc nhở hoàn thành khóa học / gia hạn chứng chỉ bằng tiếng Việt lịch sự, khích lệ, có nêu quyền lợi tài trợ 100% theo quy chế đào tạo (không nhắc mã file hay công nghệ nội bộ). Trả về JSON: {"draftSubject": "...", "draftBody": "..."}`,
        ),
        new HumanMessage(
          `QUY CHẾ:\n${kb.contextBlock}\n\nTHÔNG TIN:\n- Nhân viên: ${dto.employeeName} (${dto.employeeEmail})\n- Khóa học / Chứng chỉ: ${dto.courseName}\n- Hạn hoàn thành: ${dto.dueDate}\n- Tiến độ hiện tại: ${dto.progress ?? 80}%`,
        ),
      ]);
      const parsed = this.extractJsonObject(String(llmRes.content));
      if (parsed.draftSubject) draftSubject = String(parsed.draftSubject);
      if (parsed.draftBody) draftBody = String(parsed.draftBody);
    } catch {}

    const proposal = await this.prisma.aiActionProposal.create({
      data: {
        module: 'TRAINING',
        actionType: 'CERT_EXPIRY_REMINDER',
        targetName: dto.employeeName.trim(),
        targetEmail: dto.employeeEmail.trim(),
        department: 'Khối Kỹ thuật & Công nghệ',
        title: `Nhắc nhở đào tạo & chứng chỉ "${dto.courseName}" cho ${dto.employeeName}`,
        aiSummary: `Trợ Lý UpCareer đã đối chiếu Chính sách Đào tạo và soạn nháp thư nhắc hạn (${dto.dueDate}) chờ HR phê duyệt trước khi gửi.`,
        kbCitations: kb.citations as any,
        draftSubject,
        draftBody,
        payload: {
          employeeName: dto.employeeName.trim(),
          employeeEmail: dto.employeeEmail.trim(),
          courseName: dto.courseName.trim(),
          dueDate: dto.dueDate.trim(),
          progress: dto.progress ?? 85,
        },
        webhookPath: '/webhook/training-reminder',
        status: 'PENDING_APPROVAL',
      },
    });

    return {
      status: 'success',
      semiAutomaticMode: true,
      proposal,
      message:
        'Trợ Lý UpCareer đã soạn bản nháp nhắc nhở đào tạo. Vui lòng kiểm tra và bấm "Duyệt & Gửi Email" ở Cổng Duyệt Đề Xuất!',
    };
  }

  async generatePulseDigest(dto: {
    enpsScore?: number;
    responseRate?: string;
    totalEmployees?: number;
  }) {
    const kb = await this.retrieveContext(
      'khảo sát nhịp đập hàng tuần pulse survey phúc lợi nhân sự',
      'HR',
      'BENEFITS',
      2,
    );
    try {
      const res = await this.chatModel.invoke([
        new SystemMessage(
          'Bạn là Cố vấn Nhân sự Cấp cao. Hãy viết bản tóm tắt điều hành 3 câu ngắn gọn bằng tiếng Việt về chỉ số gắn kết nhân sự tuần này kèm 1 khuyến nghị dựa trên chính sách công ty.',
        ),
        new HumanMessage(
          `Chính sách:\n${kb.contextBlock}\n\nChỉ số tuần: eNPS=${dto.enpsScore ?? 58}, Tỷ lệ phản hồi=${dto.responseRate ?? '88.5%'}, Nhân sự=${dto.totalEmployees ?? 12}.`,
        ),
      ]);
      return {
        status: 'success',
        digest: String(res.content).trim(),
        model: this.llmModel,
      };
    } catch {
      return {
        status: 'success',
        digest:
          'Chỉ số gắn kết tuần duy trì tích cực. Đề xuất tiếp tục áp dụng chính sách Hybrid Working và rà soát sớm các đề xuất Wellbeing trong Cổng Duyệt Đề Xuất.',
        model: this.llmModel,
      };
    }
  }

  async listSurveys() {
    return this.prisma.surveySubmission.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  async listProposals(module?: string, status?: string) {
    return this.prisma.aiActionProposal.findMany({
      where: {
        ...(module && module !== 'ALL' ? { module } : {}),
        ...(status && status !== 'ALL' ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async approveProposal(
    id: string,
    reviewerEmail: string,
    overrides?: {
      draftSubject?: string;
      draftBody?: string;
      actionType?: string;
      reviewNote?: string;
    },
  ) {
    const proposal = await this.prisma.aiActionProposal.findUnique({
      where: { id },
    });
    if (!proposal) throw new NotFoundException('Không tìm thấy đề xuất AI');
    if (proposal.status !== 'PENDING_APPROVAL') {
      throw new ConflictException('Đề xuất này đã được xử lý trước đó');
    }

    const finalSubject = overrides?.draftSubject?.trim() || proposal.draftSubject;
    const finalBody = overrides?.draftBody?.trim() || proposal.draftBody;
    const basePayload =
      typeof proposal.payload === 'object' && proposal.payload !== null
        ? (proposal.payload as Record<string, any>)
        : {};
    const dispatchPayload = {
      ...basePayload,
      ...(overrides?.actionType ? { actionType: overrides.actionType } : {}),
      emailSubject: finalSubject,
      customMessage: finalBody,
      approvedBy: reviewerEmail,
      approvedAt: new Date().toISOString(),
    };

    let n8nResponse: any = null;
    let finalStatus = 'APPROVED_EXECUTED';
    try {
      const res = await axios.post(
        `${this.n8nBaseUrl}${proposal.webhookPath}`,
        dispatchPayload,
        {
          headers: process.env.N8N_API_KEY
            ? { 'x-api-key': process.env.N8N_API_KEY }
            : undefined,
          timeout: Number(process.env.N8N_APPROVAL_TIMEOUT_MS || 90000),
        },
      );
      n8nResponse = res.data;
    } catch (err: any) {
      this.logger.warn(
        `Lỗi gọi webhook ${proposal.webhookPath} khi duyệt đề xuất ${id}: ${err?.message}`,
      );
      finalStatus = 'EXECUTION_FAILED';
      n8nResponse = { error: err?.message || 'N8N_UNREACHABLE' };
    }

    const updated = await this.prisma.aiActionProposal.update({
      where: { id },
      data: {
        draftSubject: finalSubject,
        draftBody: finalBody,
        payload: dispatchPayload,
        status: finalStatus,
        reviewedBy: reviewerEmail,
        reviewedAt: new Date(),
        reviewNote: overrides?.reviewNote || 'HR đã kiểm tra dẫn chứng & phê duyệt thực thi',
        executionResult: n8nResponse,
      },
    });

    if (basePayload.surveyId) {
      await this.prisma.surveySubmission
        .update({
          where: { id: String(basePayload.surveyId) },
          data: { status: 'RESOLVED_BY_HR' },
        })
        .catch(() => {});
    }

    return {
      status: finalStatus === 'APPROVED_EXECUTED' ? 'success' : 'error',
      proposal: updated,
      n8nResponse,
      message:
        finalStatus === 'APPROVED_EXECUTED'
          ? `Đã phê duyệt và gửi thông báo tới ${proposal.targetName} (${proposal.targetEmail}) thành công!`
          : `Đã lưu phê duyệt nhưng hệ thống gửi tự động gặp lỗi kết nối: ${n8nResponse?.error}`,
    };
  }

  async rejectProposal(id: string, reviewerEmail: string, reviewNote?: string) {
    const proposal = await this.prisma.aiActionProposal.findUnique({
      where: { id },
    });
    if (!proposal) throw new NotFoundException('Không tìm thấy đề xuất AI');
    if (proposal.status !== 'PENDING_APPROVAL') {
      throw new ConflictException('Đề xuất này đã được xử lý trước đó');
    }

    const updated = await this.prisma.aiActionProposal.update({
      where: { id },
      data: {
        status: 'REJECTED',
        reviewedBy: reviewerEmail,
        reviewedAt: new Date(),
        reviewNote: reviewNote || 'HR từ chối thực thi đề xuất này',
      },
    });

    return {
      status: 'success',
      proposal: updated,
      message: 'Đã từ chối đề xuất bán tự động.',
    };
  }
}
