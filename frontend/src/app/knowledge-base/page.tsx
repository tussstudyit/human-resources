'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Bot,
  Cpu,
  Database,
  HelpCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Edit3,
  CheckCircle2,
  AlertCircle,
  Layers,
  Lock,
} from 'lucide-react';
import { Header } from '@/components/topdev/Header';
import Footer from '@/components/topdev/Footer';
import { useAuthStore } from '@/store/useAuthStore';
import {
  aiApi,
  AiCitation,
  AiEngineStatus,
  FaqItem,
  KnowledgeDocItem,
  RagEvaluationReport,
} from '@/lib/api/ai';

const CATEGORY_LABELS: Record<string, string> = {
  ALL: 'Tất cả danh mục',
  BENEFITS: 'Phúc lợi & Wellbeing',
  ONBOARDING: 'Hội nhập Onboarding',
  TRAINING_MATRIX: 'Khung năng lực & Đào tạo',
  TRAINING: 'Đào tạo & Chứng chỉ',
  PERFORMANCE: 'Hiệu suất & 360°',
  POLICY: 'Quy chế vận hành HR',
  RECRUITMENT_PUBLIC: 'Tuyển dụng công khai',
  GENERAL: 'Quy định chung',
};

const AUDIENCE_LABELS: Record<string, { label: string; badge: string }> = {
  PUBLIC: {
    label: 'Công khai (Ứng viên & Nội bộ)',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  INTERNAL: {
    label: 'Nội bộ (Nhân viên & HR)',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  HR_ONLY: {
    label: 'Mật — Chỉ Quản trị HR',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export default function KnowledgeBasePage() {
  const { user, isAuthenticated, initAuth } = useAuthStore();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const isHR = Boolean(
    isAuthenticated && user && (user.role === 'HR' || user.role === 'MANAGER'),
  );
  const isEmployee = Boolean(isAuthenticated && user && user.role === 'EMPLOYEE');

  const [engineStatus, setEngineStatus] = useState<AiEngineStatus | null>(null);
  const [docs, setDocs] = useState<KnowledgeDocItem[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [activeTab, setActiveTab] = useState<'CHAT' | 'FAQS' | 'DOCS' | 'EVAL'>('FAQS');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [reindexing, setReindexing] = useState(false);
  const [evaluatingRag, setEvaluatingRag] = useState(false);
  const [evalReport, setEvalReport] = useState<RagEvaluationReport | null>(null);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // HR Document Modal / Form state
  const [showDocForm, setShowDocForm] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [selectedDocFile, setSelectedDocFile] = useState<File | null>(null);
  const [docForm, setDocForm] = useState({
    sourceCode: '',
    title: '',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    content: '',
  });

  // HR FAQ Form state
  const [showFaqForm, setShowFaqForm] = useState(false);
  const [editingFaqId, setEditingFaqId] = useState<string | null>(null);
  const [faqForm, setFaqForm] = useState({
    question: '',
    answer: '',
    category: 'BENEFITS',
    audience: 'INTERNAL',
    keywordsStr: '',
  });

  // RAG Chat Playground state
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatLog, setChatLog] = useState<
    Array<{
      role: 'user' | 'assistant';
      content: string;
      citations?: AiCitation[];
      latencyMs?: number;
    }>
  >([
    {
      role: 'assistant',
      content:
        'Chào mừng bạn đến với Trợ lý Hỏi đáp Tri thức UpCareer (Local LLM Qwen2.5 + LangChain Vector RAG). Mọi câu trả lời đều đối chiếu trực tiếp từ Kho tri thức nội bộ và đính kèm mã tài liệu trích dẫn.',
    },
  ]);

  const loadAll = useCallback(async () => {
    try {
      const [st, docList, faqList] = await Promise.all([
        aiApi.getStatus(),
        aiApi.getDocuments(),
        aiApi.getFaqs(),
      ]);
      setEngineStatus(st);
      setDocs(docList);
      setFaqs(faqList);
    } catch (err) {
      console.warn('Lỗi tải dữ liệu Kho tri thức:', err);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll, isAuthenticated, user?.role]);

  const handleReindex = async () => {
    setReindexing(true);
    setNotice(null);
    try {
      const res = await aiApi.reindexKb();
      await loadAll();
      setNotice({
        type: 'success',
        text: `Huấn luyện & đồng bộ Vector LangChain hoàn tất: ${res.documentsIndexed} tài liệu -> ${res.chunksCreated} đoạn vector & ${res.faqsEmbedded} FAQ trong ${(res.durationMs / 1000).toFixed(1)}s!`,
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Lỗi khi đồng bộ Vector Knowledge Base.',
      });
    } finally {
      setReindexing(false);
    }
  };

  const handleEvaluateRag = async () => {
    setEvaluatingRag(true);
    setNotice(null);
    try {
      const report = await aiApi.evaluateRag();
      setEvalReport(report);
      setNotice({
        type: 'success',
        text: `Đánh giá RAG hoàn tất (${report.totalCases} câu hỏi chuẩn): Top-1 chính xác ${report.top1Accuracy}%, Top-3 Hit Rate ${report.top3HitRate}% (trung bình ${report.averageRetrievalMs}ms).`,
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể chạy bộ đánh giá RAG.',
      });
    } finally {
      setEvaluatingRag(false);
    }
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      if (editingDocId) {
        await aiApi.updateDocument(editingDocId, {
          title: docForm.title,
          category: docForm.category,
          audience: docForm.audience as any,
          content: docForm.content,
        });
        setNotice({
          type: 'success',
          text: 'Đã cập nhật tài liệu quy chế & tự động nhúng lại Vector LangChain!',
        });
      } else if (selectedDocFile) {
        await aiApi.uploadDocument(selectedDocFile, {
          sourceCode: docForm.sourceCode,
          title: docForm.title,
          category: docForm.category,
          audience: docForm.audience,
        });
        setNotice({
          type: 'success',
          text: `Đã trích xuất ${selectedDocFile.name}, lưu tài liệu và tạo vector RAG.`,
        });
      } else {
        await aiApi.createDocument(docForm);
        setNotice({
          type: 'success',
          text: 'Đã nạp tài liệu mới vào Kho tri thức & sinh Vector Embeddings vào PostgreSQL!',
        });
      }
      setShowDocForm(false);
      setEditingDocId(null);
      setSelectedDocFile(null);
      setDocForm({
        sourceCode: '',
        title: '',
        category: 'BENEFITS',
        audience: 'INTERNAL',
        content: '',
      });
      await loadAll();
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể lưu tài liệu tri thức.',
      });
    }
  };

  const handleDeleteDoc = async (id: string, title: string) => {
    if (!window.confirm(`Bạn có chắc muốn xóa tài liệu "${title}" và toàn bộ vector của tài liệu này?`)) {
      return;
    }
    try {
      await aiApi.deleteDocument(id);
      await loadAll();
      setNotice({ type: 'success', text: `Đã xóa tài liệu "${title}".` });
    } catch {
      setNotice({ type: 'error', text: 'Không thể xóa tài liệu.' });
    }
  };

  const handleSaveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const keywords = faqForm.keywordsStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (editingFaqId) {
        await aiApi.updateFaq(editingFaqId, {
          question: faqForm.question,
          answer: faqForm.answer,
          category: faqForm.category,
          audience: faqForm.audience as any,
          keywords,
        });
        setNotice({ type: 'success', text: 'Đã cập nhật câu hỏi FAQ & làm mới vector!' });
      } else {
        await aiApi.createFaq({
          question: faqForm.question,
          answer: faqForm.answer,
          category: faqForm.category,
          audience: faqForm.audience,
          keywords,
        });
        setNotice({ type: 'success', text: 'Đã thêm câu hỏi FAQ mới vào Kho tri thức!' });
      }
      setShowFaqForm(false);
      setEditingFaqId(null);
      setFaqForm({
        question: '',
        answer: '',
        category: 'BENEFITS',
        audience: 'INTERNAL',
        keywordsStr: '',
      });
      await loadAll();
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể lưu FAQ.',
      });
    }
  };

  const handleDeleteFaq = async (id: string) => {
    if (!window.confirm('Xóa câu hỏi thường gặp này khỏi hệ thống?')) return;
    try {
      await aiApi.deleteFaq(id);
      await loadAll();
      setNotice({ type: 'success', text: 'Đã xóa câu hỏi FAQ.' });
    } catch {
      setNotice({ type: 'error', text: 'Không thể xóa FAQ.' });
    }
  };

  const handleAskRag = async (presetQuestion?: string) => {
    const q = (presetQuestion ?? chatInput).trim();
    if (!q || chatSending) return;
    const historyPayload = chatLog.slice(-4).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    setChatLog((prev) => [...prev, { role: 'user', content: q }]);
    if (!presetQuestion) setChatInput('');
    setChatSending(true);
    try {
      const res = await aiApi.chat(q, historyPayload);
      setChatLog((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          citations: res.citations,
          latencyMs: res.latencyMs,
        },
      ]);
    } catch {
      setChatLog((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Không kết nối được tới dịch vụ Local LLM Ollama. Vui lòng thử lại sau.',
        },
      ]);
    } finally {
      setChatSending(false);
    }
  };

  const filteredFaqs = faqs.filter((f) => {
    const matchCat = categoryFilter === 'ALL' || f.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchSearch =
      !q ||
      f.question.toLowerCase().includes(q) ||
      f.answer.toLowerCase().includes(q) ||
      f.keywords.some((k) => k.toLowerCase().includes(q));
    return matchCat && matchSearch;
  });

  const filteredDocs = docs.filter((d) => {
    const matchCat = categoryFilter === 'ALL' || d.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchSearch =
      !q ||
      d.title.toLowerCase().includes(q) ||
      d.sourceCode.toLowerCase().includes(q) ||
      d.content.toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  return (
    <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans">
      <Header />

      <main className="flex-1 p-4 sm:p-6 md:p-8 max-w-7xl w-full mx-auto space-y-5 sm:space-y-6">
        {/* Hero Banner */}
        <div className="relative overflow-hidden bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-5 sm:p-6 md:p-8 text-white border border-slate-800 shadow-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="inline-flex flex-wrap items-center gap-1.5 sm:gap-2 font-mono text-[10px] sm:text-[11px] text-indigo-300 uppercase tracking-wider bg-indigo-950/80 px-2.5 py-1 rounded-md border border-indigo-800/60">
              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span>
                {isHR
                  ? 'QUẢN TRỊ KHO TRI THỨC & HUẤN LUYỆN LANGCHAIN RAG'
                  : isEmployee
                    ? 'CẨM NANG CHÍNH SÁCH NỘI BỘ & TRỢ LÝ HỎI ĐÁP AI'
                    : 'CỔNG HỎI ĐÁP TUYỂN DỤNG (PUBLIC FAQ)'}
              </span>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  engineStatus?.ollamaHealthy ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span className="text-emerald-400">
                {engineStatus?.llmModel || 'qwen2.5:3b'} · ZERO EXTERNAL KEY
              </span>
            </div>

            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
              {isHR
                ? '🧠 Kho Tri Thức Doanh Nghiệp (Knowledge Base) & Quản Lý FAQ'
                : isEmployee
                  ? '📚 Tra Cứu Quy Chế Nội Bộ & Hỏi Đáp Chính Sách Cùng AI'
                  : '💬 Câu Hỏi Thường Gặp Dành Cho Ứng Viên Tuyển Dụng'}
            </h1>
            <p className="text-xs md:text-sm text-slate-300 max-w-2xl leading-relaxed">
              {isHR
                ? 'Nạp văn bản quy chế, khung kỹ năng và câu hỏi FAQ để huấn luyện ngữ cảnh riêng cho Local LLM qua LangChain Vector Embeddings (lưu trực tiếp trên PostgreSQL, không dùng bất kỳ API Key bên thứ 3 nào).'
                : isEmployee
                  ? 'Tra cứu nhanh quyền lợi nghỉ phép, phúc lợi Wellbeing, quy định hội nhập, tài trợ chứng chỉ và trò chuyện trực tiếp với Trợ lý AI nội bộ.'
                  : 'Giải đáp minh bạch quy trình ứng tuyển, cách chấm điểm Rubric có bằng chứng và chính sách bảo mật hồ sơ tại UpCareer.'}
            </p>
          </div>

          {/* HR-Only Training / Upload Controls */}
          {isHR && (
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 w-full lg:w-auto shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('DOCS');
                  setEditingDocId(null);
                  setShowDocForm(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-0 px-3.5 py-2.5 rounded-xl font-bold text-xs bg-white text-slate-900 hover:bg-slate-100 shadow-md transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-indigo-600" />
                <span>Nạp Tài Liệu Quy Chế</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('FAQS');
                  setEditingFaqId(null);
                  setShowFaqForm(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-0 px-3.5 py-2.5 rounded-xl font-bold text-xs bg-indigo-600 hover:bg-indigo-700 text-white shadow-md transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm FAQ Mới</span>
              </button>
              <button
                type="button"
                onClick={handleReindex}
                disabled={reindexing}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-0 px-3.5 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-md transition disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reindexing ? 'animate-spin' : ''}`} />
                <span>{reindexing ? 'Đang nhúng Vector...' : 'Đồng Bộ Vector LangChain'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Guest Notice */}
        {!isHR && !isEmployee && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
            <div className="flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Bạn đang xem ở chế độ <strong>Ứng viên / Khách vãng lai</strong> (chỉ hiển thị FAQ Tuyển dụng công khai). Nhân viên và HR vui lòng đăng nhập để tra cứu Sổ tay chính sách nội bộ.
              </span>
            </div>
            <Link
              href="/login"
              className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 text-center"
            >
              Đăng nhập Nội bộ
            </Link>
          </div>
        )}

        {/* Notice Banner */}
        {notice && (
          <div
            className={`p-4 rounded-xl flex items-center justify-between gap-3 border text-xs md:text-sm font-semibold ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-slate-400 hover:text-slate-700 px-2 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* 4 Architecture Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
              <span>Mô Hình Local LLM</span>
              <Cpu className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-2 text-lg font-extrabold text-slate-900 font-mono">
              {engineStatus?.llmModel || 'qwen2.5:3b'}
            </div>
            <p className="text-[11px] text-emerald-600 font-semibold mt-1">
              {engineStatus?.ollamaHealthy
                ? '🟢 Tự vận hành nội bộ · Không dùng Key AI ngoài'
                : '🟠 Đang kiểm tra kết nối Ollama'}
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
              <span>Vector Embeddings (RAG)</span>
              <Layers className="w-4 h-4 text-purple-500" />
            </div>
            <div className="mt-2 text-lg font-extrabold text-slate-900 font-mono">
              {engineStatus?.knowledgeBase.vectorChunks ?? 0} Chunks ({engineStatus?.knowledgeBase.embeddingDimension ?? 768}d)
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Model nhúng: <code className="font-mono">{engineStatus?.embedModel || 'nomic-embed-text'}</code>
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
              <span>Tài Liệu Quy Chế Đã Nạp</span>
              <Database className="w-4 h-4 text-blue-500" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">
              {docs.length}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Lưu trữ bền vững trên PostgreSQL nội bộ
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500 uppercase">
              <span>Câu Hỏi Thường Gặp (FAQ)</span>
              <HelpCircle className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">
              {faqs.length}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Phân quyền tự động theo vai trò truy cập
            </p>
          </div>
        </div>

        {/* Navigation Tabs & Search Filter */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex overflow-x-auto scrollbar-none rounded-xl bg-slate-100 p-1 text-xs font-bold gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('FAQS')}
              className={`shrink-0 whitespace-nowrap px-3.5 py-2 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'FAQS'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>FAQ ({filteredFaqs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('DOCS')}
              className={`shrink-0 whitespace-nowrap px-3.5 py-2 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'DOCS'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{isHR ? 'Tài Liệu Quy Chế' : 'Sổ Tay Quy Chế'} ({filteredDocs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('CHAT')}
              className={`shrink-0 whitespace-nowrap px-3.5 py-2 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'CHAT'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>{isHR ? 'Hỏi Đáp RAG' : 'Chat Chính Sách AI'}</span>
            </button>
            {isHR && (
              <button
                type="button"
                onClick={() => setActiveTab('EVAL')}
                className={`shrink-0 whitespace-nowrap px-3.5 py-2 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'EVAL'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>Mô Hình & Đánh Giá RAG</span>
              </button>
            )}
          </div>

          {activeTab !== 'CHAT' && activeTab !== 'EVAL' && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm từ khóa chính sách, phép năm, AWS..."
                  className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>
          )}
        </div>

        {/* HR Document Form */}
        {isHR && showDocForm && (
          <section className="bg-white rounded-2xl border border-indigo-200 p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              {editingDocId
                ? 'Chỉnh Sửa Tài Liệu Quy Chế & Cập Nhật Vector'
                : 'Nạp Tài Liệu Quy Chế Mới Để Dạy AI (LangChain Ingestion)'}
            </h2>
            <form onSubmit={handleSaveDoc} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Mã tài liệu trích dẫn (VD: KB-POLICY-02)
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(editingDocId)}
                    value={docForm.sourceCode}
                    onChange={(e) => setDocForm({ ...docForm, sourceCode: e.target.value })}
                    placeholder="Tự sinh nếu để trống"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Danh mục nghiệp vụ
                  </label>
                  <select
                    value={docForm.category}
                    onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="BENEFITS">Phúc lợi & Wellbeing</option>
                    <option value="ONBOARDING">Hội nhập Onboarding</option>
                    <option value="TRAINING_MATRIX">Khung năng lực & Đào tạo</option>
                    <option value="PERFORMANCE">Hiệu suất & 360°</option>
                    <option value="POLICY">Quy chế vận hành HR</option>
                    <option value="RECRUITMENT_PUBLIC">Tuyển dụng công khai</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Phạm vi phân quyền truy xuất AI
                  </label>
                  <select
                    value={docForm.audience}
                    onChange={(e) => setDocForm({ ...docForm, audience: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="INTERNAL">Nội bộ (Nhân viên & HR)</option>
                    <option value="HR_ONLY">Mật — Chỉ Quản trị HR</option>
                    <option value="PUBLIC">Công khai (Ứng viên & Nội bộ)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Tiêu đề tài liệu quy chế *
                </label>
                <input
                  type="text"
                  required={!selectedDocFile}
                  value={docForm.title}
                  onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                  placeholder="Ví dụ: Chính sách Thưởng Dự Án & Phụ Cấp Chứng Chỉ AI 2026"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              {!editingDocId && (
                <div className="rounded-xl border border-dashed border-indigo-300 bg-indigo-50/50 p-4">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Hoặc tải tài liệu PDF, TXT, Markdown
                  </label>
                  <input
                    key={selectedDocFile?.name || 'empty-upload'}
                    type="file"
                    accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                    onChange={(event) => {
                      const file = event.target.files?.[0] || null;
                      if (file && file.size > 10 * 1024 * 1024) {
                        setSelectedDocFile(null);
                        setNotice({ type: 'error', text: 'Tệp tải lên không được vượt quá 10 MB.' });
                        return;
                      }
                      setSelectedDocFile(file);
                      if (file && !docForm.title.trim()) {
                        const fileTitle = file.name.replace(/\.[^.]+$/, '');
                        setDocForm((current) => ({ ...current, title: fileTitle }));
                      }
                    }}
                    className="block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-indigo-700"
                  />
                  <p className="mt-2 text-[11px] text-slate-500">
                    Tối đa 10 MB. PDF cần có lớp văn bản; PDF scan chưa được OCR sẽ báo không có nội dung.
                  </p>
                  {selectedDocFile && (
                    <p className="mt-1 text-xs font-semibold text-indigo-700">
                      Đang chọn: {selectedDocFile.name}
                    </p>
                  )}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Nội dung chi tiết (LangChain sẽ tự cắt nhỏ Chunk & nhúng Vector) *
                </label>
                <textarea
                  rows={6}
                  required={!selectedDocFile}
                  value={docForm.content}
                  onChange={(e) => setDocForm({ ...docForm, content: e.target.value })}
                  placeholder="Nhập toàn văn quy định, điều khoản, mức hỗ trợ cụ thể..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowDocForm(false);
                    setEditingDocId(null);
                    setSelectedDocFile(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  {selectedDocFile ? 'Tải file & Nhúng Vector' : 'Lưu & Nhúng Vector Ngay'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* HR FAQ Form */}
        {isHR && showFaqForm && (
          <section className="bg-white rounded-2xl border border-indigo-200 p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              {editingFaqId ? 'Chỉnh Sửa Câu Hỏi FAQ' : 'Thêm Câu Hỏi Thường Gặp (FAQ) Mới'}
            </h2>
            <form onSubmit={handleSaveFaq} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Danh mục</label>
                  <select
                    value={faqForm.category}
                    onChange={(e) => setFaqForm({ ...faqForm, category: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="BENEFITS">Phúc lợi & Wellbeing</option>
                    <option value="ONBOARDING">Hội nhập Onboarding</option>
                    <option value="TRAINING">Đào tạo & Chứng chỉ</option>
                    <option value="PERFORMANCE">Hiệu suất & 360°</option>
                    <option value="POLICY">Quy chế vận hành HR</option>
                    <option value="RECRUITMENT_PUBLIC">Tuyển dụng công khai</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Đối tượng được phép xem
                  </label>
                  <select
                    value={faqForm.audience}
                    onChange={(e) => setFaqForm({ ...faqForm, audience: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="INTERNAL">Nội bộ (Nhân viên & HR)</option>
                    <option value="HR_ONLY">Chỉ Quản trị HR</option>
                    <option value="PUBLIC">Công khai (Ứng viên & Nội bộ)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Từ khóa gợi ý (phân cách bằng dấu phẩy)
                  </label>
                  <input
                    type="text"
                    value={faqForm.keywordsStr}
                    onChange={(e) => setFaqForm({ ...faqForm, keywordsStr: e.target.value })}
                    placeholder="nghỉ phép, thưởng, chứng chỉ..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Câu hỏi *</label>
                <input
                  type="text"
                  required
                  value={faqForm.question}
                  onChange={(e) => setFaqForm({ ...faqForm, question: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Câu trả lời chuẩn xác *
                </label>
                <textarea
                  rows={4}
                  required
                  value={faqForm.answer}
                  onChange={(e) => setFaqForm({ ...faqForm, answer: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowFaqForm(false);
                    setEditingFaqId(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  Lưu Câu Hỏi FAQ
                </button>
              </div>
            </form>
          </section>
        )}

        {/* TAB 1: FAQS */}
        {activeTab === 'FAQS' && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredFaqs.map((f) => {
              const aud = AUDIENCE_LABELS[f.audience] || AUDIENCE_LABELS.INTERNAL;
              return (
                <div
                  key={f.id}
                  className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                        {CATEGORY_LABELS[f.category] || f.category}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${aud.badge}`}
                      >
                        {aud.label}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug">
                      ❓ {f.question}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{f.answer}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('CHAT');
                        handleAskRag(f.question);
                      }}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      Hỏi sâu thêm qua AI →
                    </button>
                    {isHR && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFaqId(f.id);
                            setFaqForm({
                              question: f.question,
                              answer: f.answer,
                              category: f.category,
                              audience: f.audience,
                              keywordsStr: (f.keywords || []).join(', '),
                            });
                            setShowFaqForm(true);
                          }}
                          className="p-1.5 text-slate-500 hover:text-indigo-600 rounded cursor-pointer"
                          title="Chỉnh sửa FAQ"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFaq(f.id)}
                          className="p-1.5 text-slate-500 hover:text-rose-600 rounded cursor-pointer"
                          title="Xóa FAQ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredFaqs.length === 0 && (
              <div className="md:col-span-2 bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
                Không tìm thấy câu hỏi FAQ phù hợp với bộ lọc hiện tại.
              </div>
            )}
          </section>
        )}

        {/* TAB 2: DOCUMENTS */}
        {activeTab === 'DOCS' && (
          <section className="space-y-4">
            {filteredDocs.map((d) => {
              const aud = AUDIENCE_LABELS[d.audience] || AUDIENCE_LABELS.INTERNAL;
              return (
                <div
                  key={d.id}
                  className="bg-white rounded-2xl border border-slate-200/90 p-5 md:p-6 shadow-xs space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded bg-slate-900 text-white">
                        {d.sourceCode}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                        {CATEGORY_LABELS[d.category] || d.category}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${aud.badge}`}
                      >
                        {aud.label}
                      </span>
                      <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                        ✓ {d.chunkCount} Vector Chunks
                      </span>
                    </div>

                    {isHR && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDocId(d.id);
                            setDocForm({
                              sourceCode: d.sourceCode,
                              title: d.title,
                              category: d.category,
                              audience: d.audience,
                              content: d.content,
                            });
                            setShowDocForm(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Sửa quy chế</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(d.id, d.title)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900">{d.title}</h3>
                  <pre className="text-xs text-slate-600 whitespace-pre-wrap font-sans bg-slate-50/80 p-4 rounded-xl border border-slate-100 leading-relaxed">
                    {d.content}
                  </pre>
                </div>
              );
            })}
          </section>
        )}

        {/* TAB 3: RAG CHAT PLAYGROUND */}
        {activeTab === 'CHAT' && (
          <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden grid grid-cols-1 lg:grid-cols-3">
            <div className="lg:col-span-2 flex flex-col min-h-[460px] border-b lg:border-b-0 lg:border-r border-slate-200">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  <span className="text-xs font-bold text-slate-800">
                    Hội thoại trực tiếp với Local LLM ({engineStatus?.llmModel || 'qwen2.5:3b'}) + LangChain Vector Store
                  </span>
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                  Zero External API Key
                </span>
              </div>

              <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[460px]">
                {chatLog.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs md:text-sm leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-indigo-600 text-white rounded-br-sm'
                          : 'bg-slate-100 text-slate-800 rounded-bl-sm'
                      }`}
                    >
                      {m.content}
                    </div>
                    {m.citations && m.citations.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {Array.from(
                          new Map(m.citations.map((c) => [c.sourceCode, c])).values(),
                        ).map((c) => (
                          <span
                            key={c.sourceCode}
                            className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            Trích dẫn: {c.sourceCode} ({Math.round(c.score * 100)}% khớp)
                          </span>
                        ))}
                        {m.latencyMs && (
                          <span className="text-[11px] font-mono text-slate-400 self-center">
                            · Phản hồi {(m.latencyMs / 1000).toFixed(2)}s
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {chatSending && (
                  <div className="text-xs text-indigo-600 font-semibold flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang truy xuất Vector PostgreSQL & suy luận trên Local LLM...</span>
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAskRag();
                }}
                className="p-3.5 border-t border-slate-200 flex items-center gap-2 bg-white"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Nhập câu hỏi kiểm tra tri thức nội bộ..."
                  className="flex-1 min-w-0 px-3.5 py-2.5 text-base sm:text-xs md:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
                <button
                  type="submit"
                  disabled={chatSending || !chatInput.trim()}
                  className="min-h-11 sm:min-h-0 px-3.5 sm:px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Gửi câu hỏi</span>
                </button>
              </form>
            </div>

            <div className="p-5 bg-slate-50/70 space-y-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Câu hỏi mẫu gợi ý theo vai trò của bạn
              </h3>
              <div className="space-y-2">
                {(isHR
                  ? [
                      'Nguyên tắc 3 bước duyệt Bán tự động trong KB-HR-SOP-01 là gì?',
                      'Khi điểm khảo sát eNPS <= 4 thì AI đề xuất gói can thiệp nào?',
                      'Chính sách tài trợ 100% chứng chỉ quốc tế áp dụng cho chứng chỉ nào?',
                      'Tỷ trọng điểm KPI và đánh giá 360 độ được tính ra sao?',
                    ]
                  : isEmployee
                    ? [
                        'Nhân viên chính thức có mấy ngày phép Mental Health Day?',
                        'Làm sao để được cấp tài khoản Email, Slack và Jira tự động?',
                        'Chính sách làm việc từ xa Hybrid Working quy định thế nào?',
                        'Công ty có tài trợ phí thi chứng chỉ AWS hay Kubernetes không?',
                      ]
                    : [
                        'Quy trình chấm điểm CV bằng Local LLM và Rubric diễn ra như thế nào?',
                        'Ứng viên nộp CV có bắt buộc tạo tài khoản trước không?',
                      ]
                ).map((sample, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={chatSending}
                    onClick={() => handleAskRag(sample)}
                    className="w-full text-left p-3 rounded-xl bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-xs font-medium text-slate-700 hover:text-indigo-800 transition cursor-pointer"
                  >
                    “{sample}”
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* TAB 4 (HR ONLY): Open-Source Model Catalog & RAG Evaluation Benchmark */}
        {isHR && activeTab === 'EVAL' && (
          <section className="space-y-5">
            {engineStatus?.knowledgeBase.dimensionMismatch && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
                <div>
                  <strong>Cảnh báo lệch chiều Vector:</strong> Dữ liệu hiện lưu ở{' '}
                  <code>{engineStatus.knowledgeBase.embeddingDimension}d</code> trong khi model nhúng{' '}
                  <code>{engineStatus.embedModel}</code> dùng{' '}
                  <code>{engineStatus.knowledgeBase.expectedDimension}d</code>. Hãy bấm{' '}
                  <strong>Đồng Bộ Vector LangChain</strong> để nhúng lại đồng nhất.
                </div>
                <button
                  type="button"
                  onClick={handleReindex}
                  disabled={reindexing}
                  className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 cursor-pointer"
                >
                  Đồng bộ lại ngay
                </button>
              </div>
            )}

            {/* Live RAG Evaluation Benchmark Runner */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Đánh Giá Độ Chính Xác Truy Xuất RAG (Benchmark Tiếng Việt)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Reranker hiện tại:{' '}
                    <span className="font-mono font-semibold text-indigo-700">
                      {engineStatus?.rerankerMode || 'Hybrid Semantic + Vietnamese Lexical Reranker'}
                    </span>
                    {typeof engineStatus?.ragMetrics?.cacheHits === 'number' && (
                      <> · Cache Hits: <strong>{engineStatus.ragMetrics.cacheHits}</strong></>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleEvaluateRag}
                  disabled={evaluatingRag}
                  className="inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-0 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Sparkles className={`w-4 h-4 ${evaluatingRag ? 'animate-spin' : ''}`} />
                  <span>{evaluatingRag ? 'Đang chạy 6 bài kiểm thử...' : 'Chạy Đánh Giá RAG (6 Câu Hỏi Chuẩn)'}</span>
                </button>
              </div>

              {evalReport && (
                <div className="space-y-4 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="text-[11px] font-bold uppercase text-emerald-700">Độ chính xác Top-1</div>
                      <div className="text-2xl font-black text-emerald-900 mt-1">{evalReport.top1Accuracy}%</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
                      <div className="text-[11px] font-bold uppercase text-indigo-700">Tỷ lệ trúng Top-3</div>
                      <div className="text-2xl font-black text-indigo-900 mt-1">{evalReport.top3HitRate}%</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[11px] font-bold uppercase text-slate-600">Độ trễ truy xuất TB</div>
                      <div className="text-2xl font-black text-slate-900 mt-1">{evalReport.averageRetrievalMs} ms</div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {evalReport.cases.map((c) => (
                      <div
                        key={c.id}
                        className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                              {c.role}
                            </span>
                            <span className="font-semibold text-slate-800">{c.question}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            Kỳ vọng: <strong className="text-slate-800">{c.expectedSourceCode}</strong> · Top-1:{' '}
                            <strong className={c.top1Hit ? 'text-emerald-700' : 'text-rose-700'}>
                              {c.topSourceCode || 'N/A'}
                            </strong>{' '}
                            ({Math.round(c.topScore * 100)}%) · {c.latencyMs}ms
                          </div>
                        </div>
                        <span
                          className={`shrink-0 w-fit text-[11px] font-bold px-2.5 py-1 rounded-full ${
                            c.top1Hit
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.top3Hit
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {c.top1Hit ? 'PASS Top-1' : c.top3Hit ? 'PASS Top-3' : 'MISS'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 5 Recommended Apache 2.0 / MIT Open-Source Models */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Danh Mục 5 Mô Hình Mã Nguồn Mở Khuyến Nghị Cho UpCareer (Apache 2.0 / MIT)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  LLM và embedding chạy local qua Ollama; reranker dùng Hybrid tích hợp hoặc service riêng. Đổi model bằng biến{' '}
                  <code className="font-mono">OLLAMA_LLM_MODEL</code> / <code className="font-mono">OLLAMA_EMBED_MODEL</code> và chạy Reindex khi đổi embedding.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {(engineStatus?.recommendedModels || []).map((m) => (
                  <div
                    key={m.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">{m.id}</span>
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {m.role}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {m.license}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{m.fitFor}</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">{m.notes}</p>
                    <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600">
                      <span>Kích thước: {m.sizeHint}</span>
                      {m.ollamaTag ? (
                        <code className="bg-slate-900 text-emerald-300 px-2 py-0.5 rounded">
                          ollama pull {m.ollamaTag}
                        </code>
                      ) : (
                        <code className="bg-slate-900 text-emerald-300 px-2 py-0.5 rounded">
                          RERANKER_URL / Hybrid tích hợp
                        </code>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
