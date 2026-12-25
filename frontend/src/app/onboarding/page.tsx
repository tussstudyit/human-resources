'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Header } from '@/components/topdev/Header';
import Footer from '@/components/topdev/Footer';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { SemiAutoApprovalPanel } from '@/components/ai/SemiAutoApprovalPanel';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/lib/api';
import { aiApi, AiProposalItem } from '@/lib/api/ai';
import {
  Compass,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
  UserCheck,
  Plus,
  Trash2,
  RefreshCw,
  Users,
  BookOpen,
  Calendar,
  Key,
  ListChecks,
  Send,
  Pencil,
  X,
} from 'lucide-react';

interface DbOnboardingTask {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  isCompleted: boolean;
  dueDate: string | null;
  createdAt: string;
}

interface ProgressSummary {
  total: number;
  completed: number;
  pending: number;
  progressPercent: number;
  isBelowThreshold: boolean;
}

interface TeamEmployeeOverview {
  userId: string;
  fullName: string;
  email: string;
  role: string;
  department: string;
  total: number;
  completed: number;
  pending: number;
  progressPercent: number;
  isBelowThreshold: boolean;
  pendingTasks: string[];
  tasks: DbOnboardingTask[];
}

interface GeneratedPlanResponse {
  model: string;
  usedLocalLlm: boolean;
  kbCitations: Array<{ sourceCode: string; title: string }>;
  plan: {
    summary: string;
    milestones30Days: string[];
    tasks: Array<{
      title: string;
      description: string;
      category: string;
      dueDaysFromNow: number;
    }>;
    draftSubject: string;
    draftBody: string;
  };
  proposal: {
    id: string;
    targetName: string;
    targetEmail: string;
    status: string;
  };
  message: string;
}

export default function OnboardingPage() {
  const { user, initAuth } = useAuthStore();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const isHR = Boolean(user && (user.role === 'HR' || user.role === 'MANAGER'));

  // Personal / selected user tasks from PostgreSQL
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedUserInfo, setSelectedUserInfo] = useState<{
    id: string;
    fullName: string;
    email: string;
    department: string;
  } | null>(null);
  const [tasks, setTasks] = useState<DbOnboardingTask[]>([]);
  const [summary, setSummary] = useState<ProgressSummary>({
    total: 0,
    completed: 0,
    pending: 0,
    progressPercent: 0,
    isBelowThreshold: true,
  });
  const [itProvisioned, setItProvisioned] = useState<{
    provisioned: boolean;
    pendingApproval?: boolean;
    approvedBy: string | null;
    approvedAt: string | null;
  }>({ provisioned: false, pendingApproval: false, approvedBy: null, approvedAt: null });
  const [employeeSearch, setEmployeeSearch] = useState('');

  // HR team overview from PostgreSQL
  const [teamOverview, setTeamOverview] = useState<{
    stats: {
      totalEmployees: number;
      employeesWithPlan: number;
      avgProgressPercent: number;
      belowThresholdCount: number;
    };
    employees: TeamEmployeeOverview[];
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [approvalRefresh, setApprovalRefresh] = useState(0);

  // Add / Edit task form
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskForm, setEditTaskForm] = useState({
    title: '',
    description: '',
    dueDate: '',
  });
  const [savingTaskEdit, setSavingTaskEdit] = useState(false);

  // HR AI 30-day Plan Generator form
  const [aiForm, setAiForm] = useState({
    userId: '',
    roleTitle: 'Kỹ sư Phần mềm Fullstack (Next.js / NestJS)',
    department: 'Tech',
    startDate: new Date().toISOString().split('T')[0],
  });
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [latestAiPlan, setLatestAiPlan] = useState<GeneratedPlanResponse | null>(null);
  const [unappliedPlanProposals, setUnappliedPlanProposals] = useState<AiProposalItem[]>([]);
  const [applyingProposalId, setApplyingProposalId] = useState<string | null>(null);
  const [sendingCheckinUserId, setSendingCheckinUserId] = useState<string | null>(null);

  const loadTasksForUser = useCallback(async (uid?: string) => {
    setLoading(true);
    try {
      const res = await api.get('/onboarding/tasks', {
        params: uid ? { userId: uid } : undefined,
      });
      setTasks(Array.isArray(res.data?.tasks) ? res.data.tasks : []);
      if (res.data?.summary) setSummary(res.data.summary);
      if (res.data?.user) setSelectedUserInfo(res.data.user);
      if (res.data?.itProvisioningStatus) {
        setItProvisioned(res.data.itProvisioningStatus);
      }
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể tải danh sách nhiệm vụ hội nhập từ cơ sở dữ liệu.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTeamOverview = useCallback(async () => {
    if (!isHR) return;
    try {
      const res = await api.get('/onboarding/overview');
      setTeamOverview(res.data);
      const list: TeamEmployeeOverview[] = res.data?.employees || [];
      if (list.length > 0) {
        setAiForm((prev) => {
          if (prev.userId) return prev;
          const preferred = list.find((e) => e.role === 'EMPLOYEE') || list[0];
          return {
            ...prev,
            userId: preferred.userId,
            department: preferred.department || 'Tech',
          };
        });
        setSelectedUserId((prev) => {
          if (prev) return prev;
          const preferred = list.find((e) => e.role === 'EMPLOYEE') || list[0];
          return preferred.userId;
        });
      }
    } catch {
      // Ignore if unauthorized
    }
  }, [isHR]);

  const loadUnappliedPlanProposals = useCallback(async () => {
    if (!isHR) return;
    try {
      const proposals = await aiApi.getProposals('ONBOARDING', 'ALL');
      const unapplied = proposals.filter(
        (p) =>
          p.actionType === 'ONBOARDING_30DAY_PLAN' &&
          p.status !== 'REJECTED' &&
          Array.isArray(p.payload?.tasks) &&
          p.payload.tasks.length > 0 &&
          !p.payload?.tasksApplied,
      );
      setUnappliedPlanProposals(unapplied);
    } catch {
      // Ignore if unauthorized
    }
  }, [isHR]);

  useEffect(() => {
    if (!user) return;
    if (isHR) {
      loadTeamOverview();
      loadUnappliedPlanProposals();
    } else {
      loadTasksForUser();
    }
  }, [user, isHR, loadTeamOverview, loadUnappliedPlanProposals, loadTasksForUser]);

  useEffect(() => {
    if (isHR && selectedUserId) {
      loadTasksForUser(selectedUserId);
    }
  }, [isHR, selectedUserId, loadTasksForUser]);

  const handleSeedDefaultTasks = async () => {
    setLoading(true);
    setBanner(null);
    try {
      const res = await api.post(
        '/onboarding/seed',
        isHR && selectedUserId ? { userId: selectedUserId } : {},
      );
      setTasks(res.data?.tasks || []);
      if (res.data?.summary) setSummary(res.data.summary);
      setBanner({
        type: 'success',
        text: 'Đã khởi tạo 4 nhiệm vụ hội nhập chuẩn vào hệ thống!',
      });
      if (isHR) await loadTeamOverview();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể khởi tạo nhiệm vụ mặc định.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleTask = async (taskId: string) => {
    setTogglingId(taskId);
    setBanner(null);
    try {
      const res = await api.patch(`/onboarding/tasks/${taskId}/toggle`);
      const updated = res.data?.task;
      if (updated) {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === taskId ? { ...t, isCompleted: updated.isCompleted } : t,
          ),
        );
      }
      if (res.data?.summary) setSummary(res.data.summary);
      if (res.data?.proposalCreated) {
        setItProvisioned((prev) => ({
          ...prev,
          pendingApproval: true,
        }));
        setBanner({
          type: 'info',
          text: 'Đã ghi nhận hoàn thành mục Nhận tài khoản và tạo đề xuất cấp phát tài khoản IT trong Cổng Duyệt Bán Tự Động để HR xác nhận.',
        });
        setApprovalRefresh((n) => n + 1);
      }
      if (isHR) await loadTeamOverview();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Lỗi khi cập nhật trạng thái nhiệm vụ.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    setAddingTask(true);
    setBanner(null);
    try {
      const res = await api.post('/onboarding/tasks', {
        ...(isHR && selectedUserId ? { userId: selectedUserId } : {}),
        title: newTaskTitle.trim(),
        description: newTaskDesc.trim() || undefined,
        dueDate: newTaskDue || undefined,
      });
      if (res.data?.task) {
        setTasks((prev) => [...prev, res.data.task]);
      }
      if (res.data?.summary) setSummary(res.data.summary);
      setNewTaskTitle('');
      setNewTaskDesc('');
      setNewTaskDue('');
      setBanner({ type: 'success', text: 'Đã lưu nhiệm vụ hội nhập mới vào cơ sở dữ liệu.' });
      if (isHR) await loadTeamOverview();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể thêm nhiệm vụ mới.',
      });
    } finally {
      setAddingTask(false);
    }
  };

  const startEditTask = (task: DbOnboardingTask) => {
    setEditingTaskId(task.id);
    setEditTaskForm({
      title: task.title,
      description: task.description || '',
      dueDate: task.dueDate ? new Date(task.dueDate).toISOString().split('T')[0] : '',
    });
  };

  const handleSaveEditTask = async (taskId: string) => {
    if (!editTaskForm.title.trim()) return;
    setSavingTaskEdit(true);
    setBanner(null);
    try {
      const res = await api.patch(`/onboarding/tasks/${taskId}`, {
        title: editTaskForm.title.trim(),
        description: editTaskForm.description.trim() || null,
        dueDate: editTaskForm.dueDate || null,
      });
      if (res.data?.task) {
        setTasks((prev) =>
          prev.map((t) => (t.id === taskId ? res.data.task : t)),
        );
      }
      if (res.data?.summary) setSummary(res.data.summary);
      setEditingTaskId(null);
      setBanner({ type: 'success', text: 'Đã cập nhật nội dung nhiệm vụ hội nhập.' });
      if (isHR) await loadTeamOverview();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể cập nhật nhiệm vụ hội nhập.',
      });
    } finally {
      setSavingTaskEdit(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!window.confirm('Bạn có chắc muốn xóa nhiệm vụ hội nhập này?')) return;
    setBanner(null);
    try {
      const res = await api.delete(`/onboarding/tasks/${taskId}`);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      if (res.data?.summary) setSummary(res.data.summary);
      setBanner({ type: 'success', text: 'Đã xóa nhiệm vụ khỏi cơ sở dữ liệu.' });
      if (isHR) await loadTeamOverview();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể xóa nhiệm vụ.',
      });
    }
  };

  const handleGenerateAiPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiForm.userId) {
      setBanner({ type: 'error', text: 'Vui lòng chọn nhân sự mới cần lập lộ trình.' });
      return;
    }
    setGeneratingPlan(true);
    setBanner(null);
    try {
      const res = await api.post<GeneratedPlanResponse>('/onboarding/ai-plan', aiForm);
      setLatestAiPlan(res.data);
      setApprovalRefresh((n) => n + 1);
      setSelectedUserId(aiForm.userId);
      await loadUnappliedPlanProposals();
      setBanner({
        type: 'success',
        text: res.data.message || 'Đã sinh lộ trình hội nhập 30 ngày và đưa vào Cổng Duyệt Bán Tự Động!',
      });
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể tạo lộ trình hội nhập từ Trợ Lý UpCareer.',
      });
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handleApplyProposalTasks = async (proposalId: string) => {
    setApplyingProposalId(proposalId);
    setBanner(null);
    try {
      const res = await api.post(`/onboarding/proposals/${proposalId}/apply-tasks`);
      if (Array.isArray(res.data?.tasks)) setTasks(res.data.tasks);
      if (res.data?.summary) setSummary(res.data.summary);
      if (res.data?.user?.id) setSelectedUserId(res.data.user.id);
      setBanner({
        type: 'success',
        text: res.data?.message || 'Đã giao danh sách nhiệm vụ 30 ngày vào hệ thống!',
      });
      if (latestAiPlan?.proposal.id === proposalId) {
        setLatestAiPlan(null);
      }
      await Promise.all([loadTeamOverview(), loadUnappliedPlanProposals()]);
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể giao nhiệm vụ từ đề xuất.',
      });
    } finally {
      setApplyingProposalId(null);
    }
  };

  const handleCreateCheckinProposal = async (targetUserId: string) => {
    setSendingCheckinUserId(targetUserId);
    setBanner(null);
    try {
      const res = await api.post('/onboarding/checkin-proposal', {
        userId: targetUserId,
        mentorEmail: user?.email,
      });
      setApprovalRefresh((n) => n + 1);
      setBanner({
        type: 'success',
        text: res.data?.message || 'Đã tạo đề xuất nhắc tiến độ hội nhập tuần đầu trong Cổng Duyệt!',
      });
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể tạo đề xuất rà soát tiến độ.',
      });
    } finally {
      setSendingCheckinUserId(null);
    }
  };

  return (
    <RoleGuard
      allowedRoles={['EMPLOYEE', 'HR', 'MANAGER']}
      pageTitle="Hội Nhập Nhân Sự Mới (Onboarding)"
    >
      <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans overflow-x-hidden">
        <Header />

        <main className="flex-1 p-4 sm:p-6 md:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* Hero Banner */}
          <div className="relative overflow-hidden bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 md:p-8 text-white border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
            <div className="relative z-10 space-y-2">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] text-indigo-300 uppercase tracking-wider bg-indigo-950/80 px-2.5 py-1 rounded-md border border-indigo-800/60 flex-wrap">
                <Compass className="w-3.5 h-3.5 text-indigo-400" />
                <span>
                  {isHR
                    ? 'QUẢN TRỊ HR · LỘ TRÌNH HỘI NHẬP 30 NGÀY & DUYỆT IT'
                    : 'KHÔNG GIAN NHÂN VIÊN · HỘI NHẬP & THỬ VIỆC 60 NGÀY'}
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-emerald-400">TRỢ LÝ UPCAREER</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
                {isHR
                  ? '🚀 Quản Trị Hội Nhập 30 Ngày & Cấp Phát Tài Khoản Bán Tự Động'
                  : '🚀 Nhiệm Vụ Hội Nhập Của Tôi & Tiến Độ Thử Việc'}
              </h1>
              <p className="text-xs md:text-sm text-slate-300 max-w-2xl leading-relaxed">
                {isHR
                  ? 'Trợ Lý UpCareer đối chiếu Cẩm nang Hội nhập & Quy trình Thử việc 60 ngày để lập lộ trình 30 ngày theo vị trí trúng tuyển, đồng thời đưa đề xuất cấp tài khoản IT và nhắc tiến độ vào Cổng Duyệt Bán Tự Động.'
                  : 'Theo dõi và hoàn thành checklist hội nhập thực tế từ cơ sở dữ liệu. Khi xác nhận mục Nhận tài khoản, yêu cầu cấp phát Email, Slack, Jira & GitHub sẽ được chuyển tới HR phê duyệt.'}
              </p>
            </div>

            <div className="relative z-10 flex items-center gap-2.5 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  if (isHR) {
                    loadTeamOverview();
                    loadUnappliedPlanProposals();
                  }
                  loadTasksForUser(isHR ? selectedUserId : undefined);
                }}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl font-bold text-xs text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
              <Link
                href="/knowledge-base"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-md"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Cẩm nang Hội nhập</span>
              </Link>
            </div>
          </div>

          {(generatingPlan || Boolean(sendingCheckinUserId)) && (
            <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-800 flex items-center gap-2.5 shadow-xs">
              <RefreshCw className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
              <span>
                Trợ Lý UpCareer đang phân tích dữ liệu, đối chiếu Cẩm nang Hội nhập & soạn thảo nội dung (thường mất 10–25 giây)...
              </span>
            </div>
          )}

          {banner && (
            <div
              className={`p-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 border ${
                banner.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : banner.type === 'info'
                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="text-slate-400 hover:text-slate-700 px-2 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
            {isHR && teamOverview ? (
              <>
                <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Tiến độ Hội nhập TB
                    </span>
                    <ListChecks className="w-4 h-4 text-indigo-500" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-indigo-700">
                      {teamOverview.stats.avgProgressPercent}%
                    </span>
                    <span className="text-xs text-slate-400">
                      ({teamOverview.stats.employeesWithPlan}/{teamOverview.stats.totalEmployees} nhân sự có lộ trình)
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">Tổng hợp trực tiếp từ dữ liệu hội nhập hệ thống</p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Cần HR Mentor Hỗ Trợ (&lt; 50%)
                    </span>
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-amber-600">
                      {teamOverview.stats.belowThresholdCount}
                    </span>
                    <span className="text-xs text-slate-400">nhân sự dưới ngưỡng ngày thứ 3</span>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">Tạo đề xuất nhắc nhở qua Cổng Duyệt Bán Tự Động</p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Hồ sơ đang xem
                    </span>
                    <UserCheck className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="mt-2">
                    <span className="text-base font-bold text-slate-900 block truncate">
                      {selectedUserInfo?.fullName || 'Chưa chọn'}
                    </span>
                    {selectedUserInfo?.email && (
                      <span className="text-[11px] text-slate-400 block truncate">
                        {selectedUserInfo.email}
                      </span>
                    )}
                    <span className="text-xs text-slate-500">
                      Hoàn thành {summary.completed}/{summary.total} việc ({summary.progressPercent}%)
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Tiến độ Checklist
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                        summary.progressPercent < 50
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {summary.progressPercent < 50 ? 'Cần tăng tốc (< 50%)' : 'Đạt chuẩn (>= 50%)'}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span
                      className={`text-3xl font-extrabold ${
                        summary.progressPercent < 50 ? 'text-amber-600' : 'text-emerald-600'
                      }`}
                    >
                      {summary.progressPercent}%
                    </span>
                    <span className="text-xs text-slate-400 font-medium">
                      ({summary.completed}/{summary.total} việc)
                    </span>
                  </div>
                  <div className="mt-3 w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        summary.progressPercent < 50 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${summary.progressPercent}%` }}
                    />
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Trạng thái Cấp Tài khoản IT
                    </span>
                    <Key className="w-4 h-4 text-purple-500" />
                  </div>
                  <div className="mt-2">
                    <span
                      className={`text-base font-bold ${
                        itProvisioned.provisioned
                          ? 'text-emerald-600'
                          : itProvisioned.pendingApproval
                            ? 'text-amber-600'
                            : 'text-slate-600'
                      }`}
                    >
                      {itProvisioned.provisioned
                        ? 'Đã được HR duyệt & cấp phát'
                        : itProvisioned.pendingApproval
                          ? 'Đã gửi yêu cầu · Đang chờ HR phê duyệt'
                          : 'Chờ hoàn thành mục Nhận tài khoản'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    {itProvisioned.provisioned
                      ? `Duyệt bởi ${itProvisioned.approvedBy}`
                      : itProvisioned.pendingApproval
                        ? 'Yêu cầu cấp Email, Slack, Jira & GitHub đã chuyển tới Cổng Duyệt HR'
                        : 'Đánh dấu xong mục "Nhận tài khoản" để gửi yêu cầu tới Cổng Duyệt HR'}
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Quy chế Thử việc
                    </span>
                    <ShieldCheck className="w-4 h-4 text-blue-500" />
                  </div>
                  <div className="mt-2 text-sm font-bold text-slate-900">
                    Mốc ngày 3 · Ngày 30 · Ngày 60
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    Ngày 3 đạt ≥ 50% checklist; đánh giá giữa kỳ ngày 30 và tổng kết thử việc ngày 60 (≥ 75/100 điểm).
                  </p>
                </div>
              </>
            )}
          </div>

          {/* HR ONLY: AI 30-Day Onboarding Plan Generator */}
          {isHR && (
            <section className="bg-white rounded-2xl border border-indigo-200/80 shadow-xs p-5 md:p-6 space-y-5">
              <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Trợ Lý UpCareer — Sinh Lộ Trình Hội Nhập 30 Ngày Theo Vị Trí Trúng Tuyển
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Đối chiếu Cẩm nang Hội nhập & Quy trình Thử việc 60 ngày để đề xuất danh sách nhiệm vụ 30 ngày và bản nháp cấp phát tài khoản IT, đưa qua Cổng Duyệt Bán Tự Động trước khi thực thi.
                  </p>
                </div>
              </div>

              <form onSubmit={handleGenerateAiPlan} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                    Nhân sự mới
                  </label>
                  <select
                    value={aiForm.userId}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const found = teamOverview?.employees.find((emp) => emp.userId === uid);
                      setAiForm((prev) => ({
                        ...prev,
                        userId: uid,
                        department: found?.department || prev.department,
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">-- Chọn nhân sự --</option>
                    {teamOverview?.employees.map((emp) => (
                      <option key={emp.userId} value={emp.userId}>
                        {emp.fullName} ({emp.email})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                    Vị trí trúng tuyển
                  </label>
                  <input
                    type="text"
                    required
                    value={aiForm.roleTitle}
                    onChange={(e) => setAiForm((p) => ({ ...p, roleTitle: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    placeholder="VD: Backend NestJS Engineer"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                    Phòng ban
                  </label>
                  <input
                    type="text"
                    required
                    value={aiForm.department}
                    onChange={(e) => setAiForm((p) => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                    Ngày nhận việc
                  </label>
                  <input
                    type="date"
                    value={aiForm.startDate}
                    onChange={(e) => setAiForm((p) => ({ ...p, startDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                  <button
                    type="submit"
                    disabled={generatingPlan}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className={`w-4 h-4 ${generatingPlan ? 'animate-spin' : ''}`} />
                    <span>
                      {generatingPlan
                        ? 'Trợ Lý UpCareer đang lập lộ trình 30 ngày...'
                        : 'AI Sinh Lộ Trình 30 Ngày & Đưa Vào Cổng Duyệt'}
                    </span>
                  </button>
                </div>
              </form>

              {latestAiPlan && (
                <div className="p-4 sm:p-5 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase text-indigo-700">
                        Lộ trình đề xuất cho {latestAiPlan.proposal.targetName}
                      </span>
                      <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                        {latestAiPlan.plan.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplyProposalTasks(latestAiPlan.proposal.id)}
                      disabled={applyingProposalId === latestAiPlan.proposal.id}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {applyingProposalId === latestAiPlan.proposal.id
                          ? 'Đang giao nhiệm vụ...'
                          : 'Duyệt & Giao Nhiệm Vụ 30 Ngày'}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {latestAiPlan.plan.milestones30Days.map((m, idx) => (
                      <div
                        key={idx}
                        className="p-3 bg-white rounded-lg border border-indigo-100 text-xs text-slate-700 leading-relaxed"
                      >
                        <strong className="text-indigo-700 block mb-1">Mốc #{idx + 1}</strong>
                        {m}
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700">
                      Danh sách nhiệm vụ 30 ngày đề xuất ({latestAiPlan.plan.tasks.length} mục):
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {latestAiPlan.plan.tasks.map((t, i) => (
                        <div
                          key={i}
                          className="p-3 bg-white rounded-lg border border-slate-200 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">{t.title}</span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                              Ngày +{t.dueDaysFromNow}
                            </span>
                          </div>
                          <p className="text-slate-600">{t.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {unappliedPlanProposals.filter((p) => p.id !== latestAiPlan?.proposal.id).length > 0 && (
                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                  <p className="text-xs font-bold text-amber-900">
                    Lộ trình 30 ngày đã tạo trước đó chưa giao nhiệm vụ cho nhân sự:
                  </p>
                  <div className="space-y-2">
                    {unappliedPlanProposals
                      .filter((p) => p.id !== latestAiPlan?.proposal.id)
                      .map((prop) => (
                        <div
                          key={prop.id}
                          className="p-3 rounded-lg bg-white border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{prop.title}</p>
                            <p className="text-slate-500 truncate">
                              {prop.targetName} ({prop.targetEmail}) ·{' '}
                              {Array.isArray(prop.payload?.tasks) ? prop.payload.tasks.length : 0} nhiệm vụ
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleApplyProposalTasks(prop.id)}
                            disabled={applyingProposalId === prop.id}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {applyingProposalId === prop.id
                                ? 'Đang giao...'
                                : 'Giao nhiệm vụ vào danh sách'}
                            </span>
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* HR ONLY: Semi-Auto Approval Gate for ONBOARDING */}
          {isHR && (
            <SemiAutoApprovalPanel
              moduleFilter={'ONBOARDING' as any}
              title="Cổng Duyệt Bán Tự Động — Hội Nhập 30 Ngày, Cấp Tài Khoản IT & Check-in Tuần Đầu"
              subtitle="Mọi lộ trình hội nhập 30 ngày, lệnh cấp phát tài khoản IT và thư nhắc tiến độ đều chờ HR rà soát, chỉnh sửa bản nháp rồi bấm Duyệt & Gửi Email."
              refreshTrigger={approvalRefresh}
              onApprovedSuccess={() => {
                loadTeamOverview();
                loadUnappliedPlanProposals();
                if (selectedUserId) loadTasksForUser(selectedUserId);
              }}
            />
          )}

          {/* Main Grid: Checklist + Team Overview (HR) or Policy (Employee) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Cols: Real PostgreSQL Onboarding Tasks Checklist */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    📋 Danh sách nhiệm vụ hội nhập{' '}
                    {selectedUserInfo
                      ? `— ${selectedUserInfo.fullName} (${selectedUserInfo.email})`
                      : ''}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Đồng bộ trực tiếp với hệ thống · Tiến độ hiện tại: {summary.progressPercent}% ({summary.completed}/{summary.total})
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {isHR && tasks.length === 0 && (
                    <button
                      type="button"
                      onClick={handleSeedDefaultTasks}
                      disabled={loading}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                    >
                      + Khởi tạo 4 mục chuẩn
                    </button>
                  )}
                  <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                    {summary.completed}/{summary.total} Hoàn thành
                  </span>
                </div>
              </div>

              {tasks.length === 0 ? (
                <div className="p-8 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500 space-y-3">
                  <p>
                    {isHR
                      ? 'Chưa có nhiệm vụ hội nhập nào được giao trong cơ sở dữ liệu.'
                      : 'HR chưa giao lộ trình hội nhập cho tài khoản của bạn. Vui lòng liên hệ HR Mentor nếu cần hỗ trợ.'}
                  </p>
                  {isHR && (
                    <button
                      type="button"
                      onClick={handleSeedDefaultTasks}
                      className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-bold text-xs hover:bg-indigo-700 cursor-pointer"
                    >
                      Khởi tạo Checklist tuần đầu chuẩn
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {tasks.map((t) => {
                    const isAccountTask = t.title.toLowerCase().includes('nhận tài khoản');
                    return (
                      <div key={t.id}>
                      <div
                        className={`p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          t.isCompleted
                            ? 'bg-emerald-50/40 border-emerald-200/80 shadow-xs'
                            : 'bg-white border-slate-200 hover:border-slate-300 shadow-xs'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                              t.isCompleted
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {t.isCompleted ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                            ) : isAccountTask ? (
                              <Key className="w-4 h-4 text-purple-600" />
                            ) : (
                              <Clock className="w-4 h-4 text-slate-500" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-slate-900">
                                {t.title}
                              </h3>
                              {t.isCompleted && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  Đã hoàn thành
                                </span>
                              )}
                              {isAccountTask && (
                                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-200">
                                  Cấp IT Bán tự động
                                </span>
                              )}
                            </div>
                            {t.description && (
                              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                {t.description}
                              </p>
                            )}
                            {t.dueDate && (
                              <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                <span>Hạn: {new Date(t.dueDate).toLocaleDateString('vi-VN')}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => handleToggleTask(t.id)}
                            disabled={togglingId === t.id}
                            className={`px-3.5 py-2 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                              t.isCompleted
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-slate-900 text-white hover:bg-slate-800'
                            } disabled:opacity-50`}
                          >
                            {togglingId === t.id
                              ? 'Đang lưu...'
                              : t.isCompleted
                                ? '✓ Đã xong'
                                : 'Đánh dấu xong'}
                          </button>
                          {isHR && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  editingTaskId === t.id
                                    ? setEditingTaskId(null)
                                    : startEditTask(t)
                                }
                                className="p-2 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                title="Chỉnh sửa nhiệm vụ (Chỉ HR/Manager)"
                              >
                                {editingTaskId === t.id ? (
                                  <X className="w-4 h-4" />
                                ) : (
                                  <Pencil className="w-4 h-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTask(t.id)}
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Xóa nhiệm vụ (Chỉ HR/Manager)"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {isHR && editingTaskId === t.id && (
                        <div className="mt-2 p-3 rounded-xl bg-indigo-50/50 border border-indigo-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          <input
                            type="text"
                            value={editTaskForm.title}
                            onChange={(e) =>
                              setEditTaskForm((p) => ({ ...p, title: e.target.value }))
                            }
                            placeholder="Tiêu đề nhiệm vụ"
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white sm:col-span-2"
                          />
                          <input
                            type="date"
                            value={editTaskForm.dueDate}
                            onChange={(e) =>
                              setEditTaskForm((p) => ({ ...p, dueDate: e.target.value }))
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
                          />
                          <input
                            type="text"
                            value={editTaskForm.description}
                            onChange={(e) =>
                              setEditTaskForm((p) => ({ ...p, description: e.target.value }))
                            }
                            placeholder="Mô tả chi tiết..."
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white sm:col-span-2"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingTaskId(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white cursor-pointer"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEditTask(t.id)}
                              disabled={savingTaskEdit}
                              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer disabled:opacity-50"
                            >
                              {savingTaskEdit ? 'Đang lưu...' : 'Lưu'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              )}

              {/* Add Real Task Form (HR / MANAGER ONLY) */}
              {isHR && (
                <form
                  onSubmit={handleAddTask}
                  className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3"
                >
                  <input
                    type="text"
                    required
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Tên nhiệm vụ hội nhập mới (HR giao việc)..."
                    className="px-3 py-2 text-xs border border-slate-200 rounded-lg sm:col-span-2"
                  />
                  <input
                    type="date"
                    value={newTaskDue}
                    onChange={(e) => setNewTaskDue(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    value={newTaskDesc}
                    onChange={(e) => setNewTaskDesc(e.target.value)}
                    placeholder="Mô tả chi tiết (không bắt buộc)..."
                    className="px-3 py-2 text-xs border border-slate-200 rounded-lg sm:col-span-2"
                  />
                  <button
                    type="submit"
                    disabled={addingTask}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{addingTask ? 'Đang thêm...' : 'Giao nhiệm vụ mới'}</span>
                  </button>
                </form>
              )}
            </div>

            {/* Right 1 Col: HR Team Tracker or Employee Policy Card */}
            <div className="space-y-6">
              {isHR && teamOverview ? (
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-600" />
                      <span>Tiến độ Nhân sự ({teamOverview.employees.length})</span>
                    </h2>
                  </div>

                  <input
                    type="text"
                    value={employeeSearch}
                    onChange={(e) => setEmployeeSearch(e.target.value)}
                    placeholder="Tìm nhanh theo tên hoặc email..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />

                  <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                    {teamOverview.employees
                      .filter((emp) => {
                        const q = employeeSearch.trim().toLowerCase();
                        if (!q) return true;
                        return `${emp.fullName} ${emp.email} ${emp.department}`
                          .toLowerCase()
                          .includes(q);
                      })
                      .map((emp) => {
                      const active = emp.userId === selectedUserId;
                      return (
                        <div
                          key={emp.userId}
                          className={`p-3 rounded-xl border transition-all space-y-2 ${
                            active
                              ? 'border-indigo-400 bg-indigo-50/40'
                              : 'border-slate-200 bg-slate-50/50 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedUserId(emp.userId)}
                              className="text-left min-w-0 cursor-pointer"
                            >
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {emp.fullName}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {emp.email}
                              </div>
                            </button>
                            <span
                              className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded shrink-0 ${
                                emp.total === 0
                                  ? 'bg-slate-200 text-slate-600'
                                  : emp.progressPercent < 50
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {emp.progressPercent}%
                            </span>
                          </div>

                          <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                emp.progressPercent < 50 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${emp.progressPercent}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-slate-500">
                              {emp.completed}/{emp.total} việc
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCreateCheckinProposal(emp.userId)}
                              disabled={sendingCheckinUserId === emp.userId}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-3 h-3" />
                              <span>
                                {sendingCheckinUserId === emp.userId
                                  ? 'Đang soạn...'
                                  : 'Nhắc tiến độ AI'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    <span>Chính sách Hội nhập & Thử việc</span>
                  </h2>
                  <div className="space-y-3 text-xs text-slate-600">
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">Mốc kiểm tra tuần đầu:</span>
                      <span className="font-bold text-slate-900">Ngày thứ 3 (≥ 50%)</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">Đánh giá giữa kỳ:</span>
                      <span className="font-bold text-indigo-700">Ngày 25–30 cùng HR Mentor</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-400">Tổng kết thử việc:</span>
                      <span className="font-bold text-emerald-600">Ngày 60 (Đạt ≥ 75/100)</span>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <span className="text-slate-400">Kênh hỗ trợ:</span>
                      <span className="font-bold text-blue-600">#mentor-onboarding</span>
                    </div>
                  </div>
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
