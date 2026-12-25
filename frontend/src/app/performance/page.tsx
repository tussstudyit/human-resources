'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Header } from '@/components/topdev/Header';
import Footer from '@/components/topdev/Footer';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { SemiAutoApprovalPanel } from '@/components/ai/SemiAutoApprovalPanel';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/lib/api';
import {
  TrendingUp,
  Send,
  CheckCircle2,
  Clock,
  BarChart3,
  Calendar,
  ExternalLink,
  RefreshCw,
  Sparkles,
  Plus,
  Trash2,
  Award,
  MessageSquare,
  Pencil,
  X,
} from 'lucide-react';

interface EmployeeReview {
  id: string | number;
  userId: string;
  name: string;
  email: string;
  role: string;
  dept: string;
  status: string;
  completed: boolean;
  avgFeedbackScore?: number | null;
  avgKpiPercent?: number | null;
  magicLink: string;
  reminded: boolean;
}

interface DbKpiMetric {
  id: string;
  userId: string;
  metricName: string;
  targetValue: number;
  actualValue: number;
  period: string;
  completionPercent: number;
  employeeName: string;
  employeeEmail: string;
  department: string;
}

interface DbFeedback {
  id: string;
  score: number;
  comment: string | null;
  period: string;
  createdAt: string;
  reviewer?: { id: string; fullName: string; email: string };
  reviewee?: { id: string; fullName: string; email: string };
}

interface AiSummaryResponse {
  model: string;
  usedLocalLlm: boolean;
  period: string;
  target: {
    userId: string | null;
    fullName: string;
    email: string;
    department: string;
  };
  metrics: {
    kpiCount: number;
    feedbackCount: number;
    kpiAveragePercent: number;
    feedbackAverageScore: number;
    weightedScorePercent: number;
    ratingBand: string;
  };
  summary: {
    executiveSummary: string;
    strengths: string[];
    improvementAreas: string[];
    improvementPlan: string[];
    draftSubject: string;
    draftBody: string;
  };
  proposal: { id: string } | null;
  message: string;
}

export default function PerformancePage() {
  const { user, initAuth } = useAuthStore();
  const [period, setPeriod] = useState('2026-Q4');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [employees, setEmployees] = useState<EmployeeReview[]>([]);
  const [kpis, setKpis] = useState<DbKpiMetric[]>([]);
  const [avgKpiPercent, setAvgKpiPercent] = useState<number>(0);
  const [feedbacks, setFeedbacks] = useState<DbFeedback[]>([]);
  const [approvalRefresh, setApprovalRefresh] = useState(0);
  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Add / Edit KPI form
  const [showKpiForm, setShowKpiForm] = useState(false);
  const [kpiForm, setKpiForm] = useState({
    userId: '',
    metricName: '',
    targetValue: 90,
    actualValue: 85,
  });
  const [savingKpi, setSavingKpi] = useState(false);
  const [editingKpiId, setEditingKpiId] = useState<string | null>(null);
  const [editKpiForm, setEditKpiForm] = useState({
    metricName: '',
    targetValue: 90,
    actualValue: 85,
  });

  // Add Feedback 360 form (HR/Manager)
  const [showFeedbackForm, setShowFeedbackForm] = useState(false);
  const [feedbackForm, setFeedbackForm] = useState({
    revieweeId: '',
    score: 5,
    comment: '',
  });
  const [savingFeedback, setSavingFeedback] = useState(false);

  // AI 360 Summary state
  const [summaryTargetUserId, setSummaryTargetUserId] = useState('');
  const [summarizing, setSummarizing] = useState(false);
  const [aiSummary, setAiSummary] = useState<AiSummaryResponse | null>(null);
  const [draftingReminder, setDraftingReminder] = useState(false);

  const loadAllPerformanceData = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [empRes, kpiRes, fbRes] = await Promise.all([
        api.get<EmployeeReview[]>('/performance/hr-employees', {
          params: { period },
        }),
        api.get('/performance/kpis', {
          params: { period },
        }),
        api.get<DbFeedback[]>('/performance/feedbacks', {
          params: { period },
        }),
      ]);

      const origin =
        typeof window !== 'undefined' ? window.location.origin : '';
      const empList = Array.isArray(empRes.data)
        ? empRes.data.map((emp) => {
            let link = (emp.magicLink || '').replace(
              'http://localhost:3000',
              origin || 'https://cvresources.tech',
            );
            if (emp.userId && !link.includes('userId=')) {
              link += `&userId=${emp.userId}`;
            }
            if (emp.email && !link.includes('email=')) {
              link += `&email=${encodeURIComponent(emp.email)}`;
            }
            return {
              ...emp,
              status: emp.completed ? 'Đã hoàn thành' : 'Chờ nộp',
              completed: Boolean(emp.completed),
              magicLink: link,
            };
          })
        : [];
      setEmployees(empList);

      if (empList.length > 0) {
        setKpiForm((prev) =>
          prev.userId ? prev : { ...prev, userId: empList[0].userId },
        );
        setFeedbackForm((prev) =>
          prev.revieweeId ? prev : { ...prev, revieweeId: empList[0].userId },
        );
        setSummaryTargetUserId((prev) => prev || empList[0].userId);
      }

      setKpis(Array.isArray(kpiRes.data?.items) ? kpiRes.data.items : []);
      setAvgKpiPercent(Number(kpiRes.data?.avgCompletionPercent || 0));
      setFeedbacks(Array.isArray(fbRes.data) ? fbRes.data : []);
    } catch (err: any) {
      setNotification({
        type: 'error',
        message:
          err?.response?.data?.message ||
          'Không thể tải dữ liệu hiệu suất từ hệ thống.',
      });
    } finally {
      setIsRefreshing(false);
    }
  }, [period]);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (user && (user.role === 'HR' || user.role === 'MANAGER')) {
      loadAllPerformanceData();
    }
  }, [user, loadAllPerformanceData]);

  const handleSeedKpis = async () => {
    const targetId = kpiForm.userId || employees[0]?.userId;
    if (!targetId) return;
    setSavingKpi(true);
    try {
      await api.post('/performance/seed-kpis', { userId: targetId });
      setNotification({
        type: 'success',
        message: 'Đã khởi tạo 3 chỉ số KPI mẫu vào hệ thống!',
      });
      await loadAllPerformanceData();
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.response?.data?.message || 'Lỗi khởi tạo KPI mẫu.',
      });
    } finally {
      setSavingKpi(false);
    }
  };

  const handleCreateKpi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kpiForm.metricName.trim() || !kpiForm.userId) return;
    setSavingKpi(true);
    setNotification(null);
    try {
      await api.post('/performance/kpis', {
        userId: kpiForm.userId,
        metricName: kpiForm.metricName.trim(),
        targetValue: Number(kpiForm.targetValue),
        actualValue: Number(kpiForm.actualValue),
        period,
      });
      setKpiForm((prev) => ({ ...prev, metricName: '' }));
      setShowKpiForm(false);
      setNotification({
        type: 'success',
        message: 'Đã lưu chỉ số KPI mới vào hệ thống!',
      });
      await loadAllPerformanceData();
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.response?.data?.message || 'Không thể lưu chỉ số KPI.',
      });
    } finally {
      setSavingKpi(false);
    }
  };

  const startEditKpi = (item: DbKpiMetric) => {
    setEditingKpiId(item.id);
    setEditKpiForm({
      metricName: item.metricName,
      targetValue: item.targetValue,
      actualValue: item.actualValue,
    });
  };

  const handleSaveEditKpi = async (kpiId: string) => {
    if (!editKpiForm.metricName.trim()) return;
    setSavingKpi(true);
    setNotification(null);
    try {
      await api.patch(`/performance/kpis/${kpiId}`, {
        metricName: editKpiForm.metricName.trim(),
        targetValue: Number(editKpiForm.targetValue),
        actualValue: Number(editKpiForm.actualValue),
      });
      setEditingKpiId(null);
      setNotification({ type: 'success', message: 'Đã cập nhật chỉ số KPI.' });
      await loadAllPerformanceData();
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.response?.data?.message || 'Không thể cập nhật chỉ số KPI.',
      });
    } finally {
      setSavingKpi(false);
    }
  };

  const handleDeleteKpi = async (kpiId: string) => {
    if (!window.confirm('Bạn có chắc muốn xóa chỉ số KPI này?')) return;
    try {
      await api.delete(`/performance/kpis/${kpiId}`);
      setNotification({ type: 'success', message: 'Đã xóa chỉ số KPI.' });
      await loadAllPerformanceData();
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.response?.data?.message || 'Không thể xóa KPI.',
      });
    }
  };

  const handleCreateFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackForm.revieweeId) return;
    setSavingFeedback(true);
    setNotification(null);
    try {
      await api.post('/performance/feedback', {
        revieweeId: feedbackForm.revieweeId,
        score: Number(feedbackForm.score),
        comment: feedbackForm.comment.trim() || undefined,
        period,
      });
      setFeedbackForm((p) => ({ ...p, comment: '' }));
      setShowFeedbackForm(false);
      setNotification({ type: 'success', message: 'Đã lưu nhận xét 360° mới vào hệ thống!' });
      await loadAllPerformanceData();
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.response?.data?.message || 'Không thể lưu nhận xét 360°.',
      });
    } finally {
      setSavingFeedback(false);
    }
  };

  const handleDeleteFeedback = async (feedbackId: string) => {
    if (!window.confirm('Bạn có chắc muốn xóa nhận xét 360° này?')) return;
    try {
      await api.delete(`/performance/feedback/${feedbackId}`);
      setNotification({ type: 'success', message: 'Đã xóa nhận xét 360°.' });
      await loadAllPerformanceData();
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err?.response?.data?.message || 'Không thể xóa nhận xét 360°.',
      });
    }
  };

  const handleGenerateAiSummary = async () => {
    setSummarizing(true);
    setNotification(null);
    try {
      const res = await api.post<AiSummaryResponse>('/performance/ai-summary', {
        userId: summaryTargetUserId || undefined,
        period,
        createProposal: Boolean(summaryTargetUserId),
      });
      setAiSummary(res.data);
      if (res.data.proposal) {
        setApprovalRefresh((n) => n + 1);
      }
      setNotification({
        type: 'success',
        message:
          res.data.message ||
          'Trợ Lý UpCareer đã tổng hợp đánh giá 360° & đề xuất kế hoạch cải thiện!',
      });
    } catch (err: any) {
      setNotification({
        type: 'error',
        message:
          err?.response?.data?.message ||
          'Không thể tổng hợp đánh giá 360° từ Trợ Lý UpCareer.',
      });
    } finally {
      setSummarizing(false);
    }
  };

  const handleDraftReminderProposal = async (targetUserId?: string) => {
    setDraftingReminder(true);
    setNotification(null);
    try {
      const res = await api.post('/performance/ai-reminder-proposal', {
        userId: targetUserId,
        period,
      });
      setApprovalRefresh((n) => n + 1);
      setNotification({
        type: 'success',
        message:
          res.data?.message ||
          'Đã soạn bản nháp thư nhắc đánh giá 360° đưa vào Cổng Duyệt Bán Tự Động!',
      });
    } catch (err: any) {
      setNotification({
        type: 'error',
        message:
          err?.response?.data?.message ||
          'Không thể tạo đề xuất nhắc đánh giá 360°.',
      });
    } finally {
      setDraftingReminder(false);
    }
  };

  const pendingCount = employees.filter((e) => !e.completed).length;

  return (
    <RoleGuard
      allowedRoles={['HR', 'MANAGER']}
      pageTitle="Quản Trị Hiệu Suất & Đánh Giá 360°"
      employeeRedirectMessage="Bảng giám sát tiến độ đánh giá toàn công ty và phát hành Magic Link chỉ dành cho Quản trị HR. Nhân viên vui lòng thực hiện tự đánh giá tại mục Biểu Mẫu Tự Đánh Giá 360°."
    >
      <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans overflow-x-hidden">
        <Header />

        <main className="flex-1 p-4 sm:p-6 md:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* Hero Banner */}
          <div className="relative overflow-hidden bg-gradient-to-r from-slate-900 via-purple-950 to-slate-900 rounded-2xl p-6 md:p-8 text-white border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
            <div className="relative z-10 space-y-2">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] text-purple-300 uppercase tracking-wider bg-purple-950/80 px-2.5 py-1 rounded-md border border-purple-800/60 flex-wrap">
                <TrendingUp className="w-3.5 h-3.5 text-purple-400" />
                <span>QUẢN TRỊ HIỆU SUẤT KPI & ĐÁNH GIÁ 360°</span>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-emerald-400">TRỢ LÝ UPCAREER · BÁN TỰ ĐỘNG</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
                📊 Hiệu Suất KPI, Tổng Hợp 360° & Cổng Duyệt Nhắc Đánh Giá
              </h1>
              <p className="text-xs md:text-sm text-slate-300 max-w-2xl leading-relaxed">
                Quản lý KPI định lượng (60%) và phản hồi đa chiều 360° (40%) đồng bộ theo kỳ đánh giá. Trợ Lý UpCareer tóm tắt nhận xét, đề xuất kế hoạch cải thiện và soạn bản nháp Magic Link chờ HR phê duyệt trước khi gửi.
              </p>
            </div>

            <div className="relative z-10 flex items-center gap-2.5 shrink-0 flex-wrap">
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className="px-3 py-2.5 rounded-xl font-bold text-xs text-slate-200 bg-slate-800/90 border border-slate-700"
              >
                <option value="2026-Q4">Kỳ 2026-Q4</option>
                <option value="2026-Q3">Kỳ 2026-Q3</option>
                <option value="2026-Q1">Kỳ 2026-Q1</option>
              </select>

              <button
                type="button"
                onClick={loadAllPerformanceData}
                disabled={isRefreshing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl font-bold text-xs text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>

              <button
                type="button"
                onClick={() => handleDraftReminderProposal(undefined)}
                disabled={draftingReminder || pendingCount === 0}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-white bg-purple-600 hover:bg-purple-700 transition-all shadow-md disabled:opacity-50 cursor-pointer"
              >
                <Send className={`w-3.5 h-3.5 ${draftingReminder ? 'animate-spin' : ''}`} />
                <span>
                  {draftingReminder
                    ? 'AI đang soạn nháp...'
                    : `AI Soạn Nhắc 360° (${pendingCount} chưa nộp)`}
                </span>
              </button>
            </div>
          </div>

          {(summarizing || draftingReminder) && (
            <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-xs font-semibold text-purple-800 flex items-center gap-2.5 shadow-xs">
              <RefreshCw className="w-4 h-4 animate-spin text-purple-600 shrink-0" />
              <span>
                Trợ Lý UpCareer đang tổng hợp KPI, phản hồi 360° & soạn bản nháp theo Quy chế Hiệu suất (thường mất 10–25 giây)...
              </span>
            </div>
          )}

          {notification && (
            <div
              className={`p-4 rounded-xl flex items-center justify-between gap-3 text-xs md:text-sm font-semibold border shadow-xs ${
                notification.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{notification.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotification(null)}
                className="text-slate-400 hover:text-slate-700 px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* 3 Metric Cards from Real PostgreSQL */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  KPI Thực Tế TB ({period})
                </span>
                <BarChart3 className="w-4 h-4 text-purple-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-purple-700">
                  {avgKpiPercent}%
                </span>
                <span className="text-xs text-slate-400 font-medium">
                  ({kpis.length} chỉ số KPI)
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Tổng hợp trực tiếp từ dữ liệu hiệu suất kỳ {period}
              </p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Chưa Nộp Review 360° ({period})
                </span>
                <Clock className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-amber-600">
                  {pendingCount}
                </span>
                <span className="text-xs text-slate-400 font-medium">
                  /{employees.length} nhân sự
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                {feedbacks.length} phản hồi 360° đã lưu trong kỳ {period}
              </p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Tỷ Trọng & Lịch Đánh Giá
                </span>
                <Calendar className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="mt-2">
                <span className="text-base font-bold text-slate-900">
                  60% KPI + 40% Phản hồi 360°
                </span>
              </div>
              <p className="mt-2 text-xs text-emerald-600 font-medium">
                Phát Magic Link ngày 25 · Hạn nộp 05 ngày làm việc
              </p>
            </div>
          </div>

          {/* AI 360° Performance Summary & Improvement Plan Panel */}
          <section className="bg-white rounded-2xl border border-purple-200/80 shadow-xs p-5 md:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-100 text-purple-600 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Trợ Lý UpCareer — Tổng Hợp Đánh Giá 360° & Đề Xuất Kế Hoạch Cải Thiện
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Phân tích điểm KPI thực tế + góp ý đa chiều 360° theo Quy chế Hiệu suất & Thang xếp loại A+/A/B/C/D, đồng thời soạn bản nháp email đưa vào Cổng Duyệt Bán Tự Động.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap w-full md:w-auto shrink-0">
                <select
                  value={summaryTargetUserId}
                  onChange={(e) => setSummaryTargetUserId(e.target.value)}
                  className="w-full sm:w-auto max-w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Toàn công ty (Tổng quan)</option>
                  {employees.map((emp) => (
                    <option key={emp.userId} value={emp.userId}>
                      {emp.name} ({emp.dept})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleGenerateAiSummary}
                  disabled={summarizing}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs text-white bg-purple-600 hover:bg-purple-700 shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${summarizing ? 'animate-spin' : ''}`} />
                  <span>
                    {summarizing ? 'Đang tổng hợp 360°...' : 'AI Tổng Hợp 360° & Lập Kế Hoạch'}
                  </span>
                </button>
              </div>
            </div>

            {aiSummary && (
              <div className="p-4 sm:p-5 rounded-xl bg-purple-50/50 border border-purple-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase text-purple-700">
                      Báo cáo 360° kỳ {aiSummary.period} — {aiSummary.target.fullName}
                    </span>
                    <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                      {aiSummary.summary.executiveSummary}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-purple-600 text-white text-xs font-bold">
                      <Award className="w-3.5 h-3.5" />
                      <span>
                        {aiSummary.metrics.weightedScorePercent}% · {aiSummary.metrics.ratingBand}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 bg-white rounded-xl border border-emerald-200 space-y-1.5">
                    <h3 className="font-bold text-emerald-700">Điểm mạnh nổi bật</h3>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {aiSummary.summary.strengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3.5 bg-white rounded-xl border border-amber-200 space-y-1.5">
                    <h3 className="font-bold text-amber-700">Điểm cần cải thiện</h3>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {aiSummary.summary.improvementAreas.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3.5 bg-white rounded-xl border border-indigo-200 space-y-1.5">
                    <h3 className="font-bold text-indigo-700">Kế hoạch cải thiện năng lực</h3>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {aiSummary.summary.improvementPlan.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Semi-Auto Approval Gate for PERFORMANCE */}
          <SemiAutoApprovalPanel
            moduleFilter={'PERFORMANCE' as any}
            title="Cổng Duyệt Bán Tự Động — Tổng Hợp 360° & Nhắc Nộp Magic Link"
            subtitle="Mọi email trao đổi kết quả 360° và thư nhắc nộp biểu mẫu đánh giá đều chờ HR rà soát, chỉnh sửa câu chữ rồi bấm Duyệt & Gửi Email."
            refreshTrigger={approvalRefresh}
            onApprovedSuccess={() => loadAllPerformanceData()}
          />

          {/* Real KPI Metrics CRUD & Comparison Chart */}
          <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  📈 Chỉ Số KPI Thực Tế vs Mục Tiêu ({period})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Quản lý trực tiếp các chỉ số KPI theo từng nhân sự và kỳ đánh giá
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {kpis.length === 0 && (
                  <button
                    type="button"
                    onClick={handleSeedKpis}
                    disabled={savingKpi}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 cursor-pointer"
                  >
                    + Khởi tạo KPI mẫu
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowKpiForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showKpiForm ? 'Đóng form' : 'Thêm KPI mới'}</span>
                </button>
              </div>
            </div>

            {showKpiForm && (
              <form
                onSubmit={handleCreateKpi}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
              >
                <select
                  value={kpiForm.userId}
                  onChange={(e) => setKpiForm((p) => ({ ...p, userId: e.target.value }))}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  required
                >
                  <option value="">-- Nhân sự --</option>
                  {employees.map((emp) => (
                    <option key={emp.userId} value={emp.userId}>
                      {emp.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={kpiForm.metricName}
                  onChange={(e) =>
                    setKpiForm((p) => ({ ...p, metricName: e.target.value }))
                  }
                  placeholder="Tên chỉ số KPI..."
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg lg:col-span-2 bg-white"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.1"
                    value={kpiForm.actualValue}
                    onChange={(e) =>
                      setKpiForm((p) => ({ ...p, actualValue: Number(e.target.value) }))
                    }
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    placeholder="Thực tế"
                  />
                  <span className="text-xs text-slate-400">/</span>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.1"
                    value={kpiForm.targetValue}
                    onChange={(e) =>
                      setKpiForm((p) => ({ ...p, targetValue: Number(e.target.value) }))
                    }
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    placeholder="Mục tiêu"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingKpi}
                  className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  {savingKpi ? 'Đang lưu...' : 'Lưu KPI'}
                </button>
              </form>
            )}

            {kpis.length === 0 ? (
              <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                Chưa có bản ghi KPI nào trong cơ sở dữ liệu. Nhấn &ldquo;Thêm KPI mới&rdquo; hoặc &ldquo;Khởi tạo KPI mẫu&rdquo; để bắt đầu.
              </div>
            ) : (
              <div className="space-y-3">
                {kpis.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="font-bold text-slate-800">
                        {item.metricName}
                        <span className="ml-2 font-normal text-slate-500">
                          · {item.employeeName} ({item.period})
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 font-mono font-bold">
                        <span
                          className={
                            item.actualValue >= item.targetValue
                              ? 'text-emerald-600'
                              : 'text-amber-600'
                          }
                        >
                          {item.actualValue} / {item.targetValue} ({item.completionPercent}%)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            editingKpiId === item.id
                              ? setEditingKpiId(null)
                              : startEditKpi(item)
                          }
                          className="text-slate-400 hover:text-purple-600 cursor-pointer"
                          title="Chỉnh sửa KPI"
                        >
                          {editingKpiId === item.id ? (
                            <X className="w-3.5 h-3.5" />
                          ) : (
                            <Pencil className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteKpi(item.id)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Xóa KPI"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {editingKpiId === item.id && (
                      <div className="p-3 rounded-lg bg-white border border-purple-200 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                        <input
                          type="text"
                          value={editKpiForm.metricName}
                          onChange={(e) =>
                            setEditKpiForm((p) => ({ ...p, metricName: e.target.value }))
                          }
                          className="px-2.5 py-1.5 border border-slate-200 rounded-lg sm:col-span-2"
                        />
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step="0.1"
                            value={editKpiForm.actualValue}
                            onChange={(e) =>
                              setEditKpiForm((p) => ({
                                ...p,
                                actualValue: Number(e.target.value),
                              }))
                            }
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg"
                            placeholder="Thực tế"
                          />
                          <span className="text-slate-400">/</span>
                          <input
                            type="number"
                            min={1}
                            step="0.1"
                            value={editKpiForm.targetValue}
                            onChange={(e) =>
                              setEditKpiForm((p) => ({
                                ...p,
                                targetValue: Number(e.target.value),
                              }))
                            }
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg"
                            placeholder="Mục tiêu"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingKpiId(null)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditKpi(item.id)}
                            disabled={savingKpi}
                            className="px-3 py-1.5 rounded-lg bg-purple-600 text-white font-bold cursor-pointer disabled:opacity-50"
                          >
                            Lưu
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          item.actualValue >= item.targetValue
                            ? 'bg-gradient-to-r from-purple-600 to-emerald-500'
                            : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.min(100, item.completionPercent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 360 Feedback Employees List & Submitted Feedbacks */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    👥 Tiến Độ Nộp Đánh Giá 360° & Magic Links ({period})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Bấm &ldquo;AI Soạn nhắc&rdquo; để tạo bản nháp nhắc nộp qua Cổng Duyệt Bán Tự Động
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg">
                  {employees.filter((e) => e.completed).length}/{employees.length} Hoàn tất
                </span>
              </div>

              <div className="space-y-3">
                {employees.map((emp) => (
                  <div
                    key={emp.userId}
                    className="p-3.5 bg-white border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-300 transition-all shadow-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold text-xs uppercase shrink-0 ${
                          emp.completed
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-purple-100 text-purple-700'
                        }`}
                      >
                        {emp.name[0]}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {emp.name}
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium">
                            ({emp.dept})
                          </span>
                        </div>
                        <span className="text-xs text-slate-500 block truncate">
                          {emp.email}
                          {emp.avgFeedbackScore ? ` · 360°: ${emp.avgFeedbackScore}/5` : ''}
                          {emp.avgKpiPercent !== null && emp.avgKpiPercent !== undefined
                            ? ` · KPI: ${emp.avgKpiPercent}%`
                            : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center flex-wrap">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          emp.completed
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {emp.status}
                      </span>

                      <a
                        href={emp.magicLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200"
                      >
                        <ExternalLink className="w-3 h-3 text-slate-500" />
                        <span>Xem form</span>
                      </a>

                      {!emp.completed && (
                        <button
                          type="button"
                          onClick={() => handleDraftReminderProposal(emp.userId)}
                          disabled={draftingReminder}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" />
                          <span>AI Soạn nhắc</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Submitted 360 Feedbacks Feed */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-purple-600" />
                  <span>Nhận xét 360° ({feedbacks.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setShowFeedbackForm((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{showFeedbackForm ? 'Đóng' : 'Thêm góp ý'}</span>
                </button>
              </div>

              {showFeedbackForm && (
                <form
                  onSubmit={handleCreateFeedback}
                  className="p-3 rounded-xl bg-purple-50/50 border border-purple-200 space-y-2.5 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      required
                      value={feedbackForm.revieweeId}
                      onChange={(e) =>
                        setFeedbackForm((p) => ({ ...p, revieweeId: e.target.value }))
                      }
                      className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">-- Nhân sự được đánh giá --</option>
                      {employees.map((emp) => (
                        <option key={emp.userId} value={emp.userId}>
                          {emp.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={feedbackForm.score}
                      onChange={(e) =>
                        setFeedbackForm((p) => ({ ...p, score: Number(e.target.value) }))
                      }
                      className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    >
                      {[5, 4, 3, 2, 1].map((s) => (
                        <option key={s} value={s}>
                          Điểm 360°: {s}/5 ★
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={feedbackForm.comment}
                    onChange={(e) =>
                      setFeedbackForm((p) => ({ ...p, comment: e.target.value }))
                    }
                    placeholder="Nhập nhận xét đóng góp cho nhân sự trong kỳ..."
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingFeedback}
                      className="px-3.5 py-1.5 rounded-lg bg-purple-600 text-white font-bold cursor-pointer disabled:opacity-50"
                    >
                      {savingFeedback ? 'Đang lưu...' : 'Lưu nhận xét'}
                    </button>
                  </div>
                </form>
              )}

              {feedbacks.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Chưa có nhận xét 360° nào trong kỳ {period}.
                </p>
              ) : (
                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                  {feedbacks.map((fb) => (
                    <div
                      key={fb.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 truncate">
                          {fb.reviewee?.fullName || 'Nhân sự'}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800">
                            {fb.score}/5 ★
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteFeedback(fb.id)}
                            className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                            title="Xóa nhận xét 360°"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        {fb.comment || 'Không có ghi chú chi tiết.'}
                      </p>
                      <div className="text-[10px] text-slate-400">
                        Người gửi: {fb.reviewer?.fullName || 'Tự đánh giá'} ·{' '}
                        {new Date(fb.createdAt).toLocaleDateString('vi-VN')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </main>
        <Footer />
      </div>
    </RoleGuard>
  );
}
