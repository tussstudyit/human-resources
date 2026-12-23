import { api } from '@/lib/api';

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

export interface AiEngineStatus {
  engine: string;
  externalApiKeysUsed: boolean;
  ollamaHealthy: boolean;
  ollamaBaseUrl: string;
  llmModel: string;
  embedModel: string;
  rerankerMode?: string;
  availableModels: string[];
  recommendedModels?: RecommendedOpenModel[];
  knowledgeBase: {
    documents: number;
    vectorChunks: number;
    faqs: number;
    embeddingDimension: number;
    expectedDimension?: number;
    dimensionMismatch?: boolean;
  };
  pendingApprovals: number;
  ragMetrics: {
    completedRequests: number;
    averageLatencyMs: number | null;
    cacheHits?: number;
  };
}

export interface RagEvaluationReport {
  embedModel: string;
  llmModel: string;
  rerankerMode: string;
  totalCases: number;
  top1Accuracy: number;
  top3HitRate: number;
  averageRetrievalMs: number;
  totalDurationMs: number;
  cases: Array<{
    id: string;
    role: string;
    question: string;
    expectedSourceCode: string;
    topSourceCode: string | null;
    top3SourceCodes: string[];
    topScore: number;
    top1Hit: boolean;
    top3Hit: boolean;
    latencyMs: number;
  }>;
}

export interface KnowledgeDocItem {
  id: string;
  sourceCode: string;
  title: string;
  category: string;
  audience: 'PUBLIC' | 'INTERNAL' | 'HR_ONLY';
  content: string;
  isActive: boolean;
  chunkCount: number;
  indexedAt: string | null;
  createdBy?: string | null;
  updatedAt: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: string;
  audience: 'PUBLIC' | 'INTERNAL' | 'HR_ONLY';
  keywords: string[];
  isPublished: boolean;
  updatedAt: string;
}

export interface AiCitation {
  sourceCode: string;
  title: string;
  category: string;
  score: number;
  snippet: string;
}

export interface RagChatResponse {
  answer: string;
  citations: AiCitation[];
  matchedFaqs: Array<{
    id: string;
    question: string;
    answer: string;
    category: string;
    score: number;
  }>;
  model: string;
  embedModel: string;
  roleScope: string;
  latencyMs: number;
}

export interface AiProposalItem {
  id: string;
  module: string;
  actionType: string;
  targetName: string;
  targetEmail: string;
  department?: string | null;
  title: string;
  aiSummary: string;
  kbCitations?: Array<{ sourceCode: string; title: string }>;
  draftSubject?: string | null;
  draftBody?: string | null;
  payload: Record<string, any>;
  webhookPath: string;
  status: 'PENDING_APPROVAL' | 'APPROVED_EXECUTED' | 'REJECTED' | 'EXECUTION_FAILED';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  createdAt: string;
}

export const aiApi = {
  getStatus: () => api.get<AiEngineStatus>('/ai/status').then((r) => r.data),
  getDocuments: (category?: string) =>
    api
      .get<KnowledgeDocItem[]>('/ai/kb/documents', {
        params: category && category !== 'ALL' ? { category } : undefined,
      })
      .then((r) => r.data),
  createDocument: (data: {
    sourceCode?: string;
    title: string;
    category: string;
    audience: string;
    content: string;
  }) => api.post<KnowledgeDocItem>('/ai/kb/documents', data).then((r) => r.data),
  uploadDocument: (
    file: File,
    metadata: {
      sourceCode?: string;
      title?: string;
      category: string;
      audience: string;
    },
  ) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('sourceCode', metadata.sourceCode || '');
    formData.append('title', metadata.title || '');
    formData.append('category', metadata.category);
    formData.append('audience', metadata.audience);
    return api.post<KnowledgeDocItem>('/ai/kb/upload', formData).then((r) => r.data);
  },
  updateDocument: (id: string, data: Partial<KnowledgeDocItem>) =>
    api.patch<KnowledgeDocItem>(`/ai/kb/documents/${id}`, data).then((r) => r.data),
  deleteDocument: (id: string) =>
    api.delete(`/ai/kb/documents/${id}`).then((r) => r.data),
  reindexKb: () => api.post('/ai/kb/reindex').then((r) => r.data),
  getDocumentChunks: (id: string) =>
    api
      .get<{
        document: { id: string; sourceCode: string; title: string; chunkCount: number };
        chunks: Array<{ id: string; chunkIndex: number; content: string; embeddingDimension: number }>;
      }>(`/ai/kb/documents/${id}/chunks`)
      .then((r) => r.data),
  evaluateRag: () =>
    api.post<RagEvaluationReport>('/ai/kb/evaluate').then((r) => r.data),

  getFaqs: (category?: string, search?: string) =>
    api
      .get<FaqItem[]>('/ai/faqs', {
        params: {
          ...(category && category !== 'ALL' ? { category } : {}),
          ...(search ? { search } : {}),
        },
      })
      .then((r) => r.data),
  createFaq: (data: {
    question: string;
    answer: string;
    category: string;
    audience: string;
    keywords?: string[];
  }) => api.post<FaqItem>('/ai/faqs', data).then((r) => r.data),
  updateFaq: (id: string, data: Partial<FaqItem>) =>
    api.patch<FaqItem>(`/ai/faqs/${id}`, data).then((r) => r.data),
  deleteFaq: (id: string) => api.delete(`/ai/faqs/${id}`).then((r) => r.data),

  chat: (question: string, history?: Array<{ role: string; content: string }>) =>
    api
      .post<RagChatResponse>('/ai/chat', { question, history })
      .then((r) => r.data),

  submitEmployeeSurvey: (data: {
    employeeName?: string;
    department?: string;
    enpsScore: number;
    textAnswer: string;
  }) => api.post('/ai/survey-submit', data).then((r) => r.data),

  getSurveys: () => api.get('/ai/surveys').then((r) => r.data),
  getSkillGaps: (propose = false) =>
    api
      .get('/ai/skill-gaps', { params: propose ? { propose: 'true' } : undefined })
      .then((r) => r.data),

  getProposals: (module?: string, status?: string) =>
    api
      .get<AiProposalItem[]>('/ai/proposals', {
        params: {
          ...(module ? { module } : {}),
          ...(status ? { status } : {}),
        },
      })
      .then((r) => r.data),
  draftWellbeingProposal: (data: any) =>
    api.post('/ai/proposals/wellbeing', data).then((r) => r.data),
  draftTrainingReminderProposal: (data: any) =>
    api.post('/ai/proposals/training-reminder', data).then((r) => r.data),
  approveProposal: (
    id: string,
    overrides?: {
      draftSubject?: string;
      draftBody?: string;
      actionType?: string;
      reviewNote?: string;
    },
  ) => api.post(`/ai/proposals/${id}/approve`, overrides || {}).then((r) => r.data),
  rejectProposal: (id: string, reviewNote?: string) =>
    api
      .post(`/ai/proposals/${id}/reject`, { reviewNote })
      .then((r) => r.data),
};
