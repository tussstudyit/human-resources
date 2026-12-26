'use client';

import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import { Header } from '@/components/topdev/Header';
import Footer from '@/components/topdev/Footer';
import { api } from '@/lib/api';
import { aiApi, type AiEngineStatus } from '@/lib/api/ai';
import {
  Users,
  Briefcase,
  Building2,
  Sparkles,
  Search,
  CheckCircle2,
  Shield,
  ArrowUpRight,
  TrendingUp,
  X,
  Filter,
  Layers,
  ArrowRight,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Calendar,
  Archive,
  ExternalLink,
  Compass,
  Heart,
  Bot,
  UserPlus,
  GraduationCap,
  Lock,
  Cpu,
  Database,
  HelpCircle,
  RefreshCw,
} from 'lucide-react';
import Link from 'next/link';
import { RecruitmentDashboardStats } from '@/types/recruitment';
import { formatRelativeTime } from '@/lib/recruitment-utils';

interface Employee {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  department?: {
    id: string;
    name: string;
  } | null;
}

interface Department {
  id: string;
  name: string;
  description?: string | null;
  _count?: {
    users?: number;
  } | null;
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, isAuthenticated, isInitialized, initAuth } = useAuthStore();

  const [departments, setDepartments] = useState<Department[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [recruitmentStats, setRecruitmentStats] = useState<RecruitmentDashboardStats | null>(null);
  const [aiEngineStatus, setAiEngineStatus] = useState<AiEngineStatus | null>(null);
  const [aiStatusLoading, setAiStatusLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'ACTIVE'>('ALL');
  const [userActionBusyId, setUserActionBusyId] = useState<string | null>(null);
  const [userActionNotice, setUserActionNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [activeBottomView, setActiveBottomView] = useState<'ALL' | 'EMPLOYEES' | 'DEPARTMENTS'>('ALL');
  const [employeePage, setEmployeePage] = useState(1);
  const EMPLOYEES_PER_PAGE = 8;

  const refreshEmployees = useCallback(async () => {
    try {
      const res = await api.get('/auth/users');
      setEmployees(res.data);
    } catch (error) {
      console.error('Lỗi tải users:', error);
    }
  }, []);

  const handleApproveUser = async (emp: Employee) => {
    setUserActionBusyId(emp.id);
    setUserActionNotice(null);
    try {
      const res = await api.patch(`/auth/users/${emp.id}/approve`);
      setUserActionNotice({
        type: 'success',
        text: res.data?.message || `Đã phê duyệt tài khoản ${emp.fullName}`,
      });
      await refreshEmployees();
    } catch (err: any) {
      setUserActionNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể phê duyệt tài khoản.',
      });
    } finally {
      setUserActionBusyId(null);
    }
  };

  const handleRejectPendingUser = async (emp: Employee) => {
    if (!window.confirm(`Từ chối và xóa yêu cầu đăng ký của ${emp.fullName} (${emp.email})?`)) {
      return;
    }
    setUserActionBusyId(emp.id);
    setUserActionNotice(null);
    try {
      const res = await api.delete(`/auth/users/${emp.id}/reject`);
      setUserActionNotice({
        type: 'success',
        text: res.data?.message || `Đã từ chối tài khoản ${emp.fullName}`,
      });
      await refreshEmployees();
    } catch (err: any) {
      setUserActionNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể từ chối tài khoản.',
      });
    } finally {
      setUserActionBusyId(null);
    }
  };

  const handleDeactivateUser = async (emp: Employee) => {
    if (!window.confirm(`Tạm khóa tài khoản ${emp.fullName} (${emp.email})?`)) {
      return;
    }
    setUserActionBusyId(emp.id);
    setUserActionNotice(null);
    try {
      const res = await api.patch(`/auth/users/${emp.id}/deactivate`);
      setUserActionNotice({
        type: 'success',
        text: res.data?.message || `Đã tạm khóa tài khoản ${emp.fullName}`,
      });
      await refreshEmployees();
    } catch (err: any) {
      setUserActionNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể khóa tài khoản.',
      });
    } finally {
      setUserActionBusyId(null);
    }
  };

  const handleDeleteUser = async (emp: Employee) => {
    if (emp.role === 'HR') return;
    if (
      !window.confirm(
        `Xóa vĩnh viễn tài khoản ${emp.fullName} (${emp.email})? Hành động này không thể hoàn tác.`,
      )
    ) {
      return;
    }
    setUserActionBusyId(emp.id);
    setUserActionNotice(null);
    try {
      const res = await api.delete(`/auth/users/${emp.id}`);
      setUserActionNotice({
        type: 'success',
        text: res.data?.message || `Đã xóa tài khoản ${emp.fullName}`,
      });
      await refreshEmployees();
    } catch (err: any) {
      setUserActionNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Không thể xóa tài khoản.',
      });
    } finally {
      setUserActionBusyId(null);
    }
  };

  const refreshAiStatus = useCallback(async () => {
    setAiStatusLoading(true);
    try {
      setAiEngineStatus(await aiApi.getStatus());
    } catch (error) {
      console.warn('Lỗi tải trạng thái Local LLM & RAG:', error);
    } finally {
      setAiStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    setEmployeePage(1);
  }, [searchTerm, selectedDeptFilter, statusFilter]);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (isInitialized && !isAuthenticated) {
      router.push('/login');
    }
  }, [isInitialized, isAuthenticated, router]);

  useEffect(() => {
    if (isAuthenticated) {
      void refreshAiStatus();
      api
        .get('/departments')
        .then((res) => setDepartments(res.data))
        .catch((err) => console.error('Lỗi tải departments:', err));

      api
        .get('/auth/users')
        .then((res) => setEmployees(res.data))
        .catch((err) => console.error('Lỗi tải users:', err));

      api
        .get('/recruitment/stats')
        .then((res) => setRecruitmentStats(res.data))
        .catch((err) => console.error('Lỗi tải recruitment stats:', err));
    }
  }, [isAuthenticated, refreshAiStatus]);

  const pendingEmployeesCount = useMemo(
    () => employees.filter((e) => !e.isActive).length,
    [employees],
  );

  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      const matchesSearch =
        emp.fullName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.email.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesDept =
        selectedDeptFilter === 'ALL' || emp.department?.id === selectedDeptFilter;
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'PENDING' ? !emp.isActive : emp.isActive);
      return matchesSearch && matchesDept && matchesStatus;
    });
  }, [employees, searchTerm, selectedDeptFilter, statusFilter]);

  const totalEmployeePages = Math.max(1, Math.ceil(filteredEmployees.length / EMPLOYEES_PER_PAGE));
  const paginatedEmployees = useMemo(() => {
    const start = (employeePage - 1) * EMPLOYEES_PER_PAGE;
    return filteredEmployees.slice(start, start + EMPLOYEES_PER_PAGE);
  }, [filteredEmployees, employeePage]);

  const scrollToSection = (id: string, view?: 'ALL' | 'EMPLOYEES' | 'DEPARTMENTS') => {
    if (view) {
      setActiveBottomView(view);
    }
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);
  };

  if (!isInitialized || !user) {
    return (
      <div className="min-h-screen bg-[#fafafa] flex items-center justify-center text-[#171717] text-xs font-mono">
        <div className="flex items-center space-x-2.5 p-4 rounded-[6px] border border-[#ebebeb] bg-white shadow-[0px_1px_1px_rgba(0,0,0,0.04)]">
          <div className="h-4 w-4 border-2 border-[#171717] border-t-transparent rounded-full animate-spin"></div>
          <span className="text-[#4d4d4d]">VERIFYING_PERMISSIONS...</span>
        </div>
      </div>
    );
  }

  if (user.role === 'EMPLOYEE') {
    return (
      <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans">
        <Header />
        <main className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-4 shadow-xs">
            <Lock className="w-6 h-6 text-amber-600" />
          </div>
          <div className="font-mono text-[11px] text-amber-600 font-bold uppercase tracking-wider mb-1">
            403 - Giới hạn phân quyền tài khoản
          </div>
          <h2 className="text-xl font-bold tracking-tight mb-2 text-slate-900">
            Khu Vực Quản Trị Dành Cho Ban Quản Trị HR
          </h2>
          <p className="text-xs text-slate-600 max-w-md mb-6 leading-relaxed">
            Bạn đang đăng nhập với tài khoản Nhân viên ({user.fullName}). Bảng điều khiển quản trị tổng quan chỉ dành cho cấp HR / Quản lý. Vui lòng chuyển sang Không Gian Nhân Viên để theo dõi hội nhập, đào tạo và khảo sát cá nhân.
          </p>
          <div className="flex items-center gap-3">
            <Link
              href="/onboarding"
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors shadow-xs"
            >
              Vào Không Gian Nhân Viên
            </Link>
            <Link
              href="/"
              className="px-4 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors shadow-xs"
            >
              Về Cổng Việc Làm UpCareer
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const totalCandidates = recruitmentStats?.totalCandidates ?? 0;
  const pipeline = recruitmentStats?.pipeline ?? {
    pending: 0,
    evaluated: 0,
    interview: 0,
    talentPool: 0,
    rejected: 0,
  };

  const formatRate = (count: number) => {
    if (totalCandidates <= 0) return '0.0%';
    return `${((count / totalCandidates) * 100).toFixed(1)}%`;
  };

  const dynamicFunnelStages = [
    {
      name: '1. Nộp hồ sơ',
      count: totalCandidates.toString(),
      rate: '100%',
      color: 'bg-red-600',
      desc: 'Tổng ứng viên tiếp nhận trên hệ thống',
    },
    {
      name: '2. Chờ AI thẩm định',
      count: pipeline.pending.toString(),
      rate: formatRate(pipeline.pending),
      color: 'bg-amber-500',
      desc: 'Chờ AI trích xuất kỹ năng & chấm điểm',
    },
    {
      name: '3. AI đã chấm điểm',
      count: pipeline.evaluated.toString(),
      rate: formatRate(pipeline.evaluated),
      color: 'bg-sky-500',
      desc: 'Trợ Lý UpCareer đã thẩm định năng lực hồ sơ',
    },
    {
      name: '4. Lịch Phỏng vấn (Meet)',
      count: pipeline.interview.toString(),
      rate: formatRate(pipeline.interview),
      color: 'bg-emerald-500',
      desc: 'Hệ thống tự động xếp lịch Google Meet',
    },
    {
      name: '5. Kho nhân tài (Pool)',
      count: pipeline.talentPool.toString(),
      rate: formatRate(pipeline.talentPool),
      color: 'bg-indigo-600',
      desc: 'Kho nhân tài',
    },
    {name:'6. Cần HR xem xét',count:String(pipeline.review??0),rate:formatRate(pipeline.review??0),color:'bg-orange-500',desc:'Cần HR xem xét'},
    {name:'7. Đã từ chối',count:String(pipeline.rejected),rate:formatRate(pipeline.rejected),color:'bg-rose-600',desc:'Đã từ chối'},
    {name:'8. Lỗi xử lý',count:String(pipeline.failed??0),rate:formatRate(pipeline.failed??0),color:'bg-slate-500',desc:'Lỗi xử lý'},
  ];

  const ready=recruitmentStats?.agents?.find(agent=>agent.id==='recruitment-agent')?.isLive;
  const agents = [
    {
      title: 'AI Recruitment Agent',
      desc: 'Phân tích CV, chấm điểm ứng viên & duyệt bán tự động trước khi xếp lịch Meet.',
      icon: Briefcase,
      tag: 'Cốt lõi',
      href: '/recruitment',
      stats: ready==null?'Chưa xác nhận kết nối':ready?'Hệ thống tự động sẵn sàng':'Tạm mất kết nối tự động hóa',
      tasksCount: totalCandidates > 0 ? `${totalCandidates} hồ sơ đã tiếp nhận` : 'Sẵn sàng tiếp nhận',
      active: !!ready,
      workflows: ['Trích xuất CV AI', 'Xếp lịch tự động', 'Kho dữ liệu nhân tài'],
    },
  ];

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'HR':
        return 'bg-[#f2f2f2] text-[#171717] border-[#ebebeb]';
      case 'MANAGER':
        return 'bg-[#d3e5ff] text-[#0761d1] border-[#0070f3]/20';
      default:
        return 'bg-[#f2f2f2] text-[#4d4d4d] border-[#ebebeb]';
    }
  };

  return (
    <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans">
      <Header />

      <main className="p-6 md:p-8 space-y-7 flex-1 max-w-7xl w-full mx-auto">
          {/* Welcome Banner - UpCareer Dark Slate with Agent live status & Portal shortcut */}
          <div className="relative overflow-hidden bg-[#0F172A] rounded-[16px] p-6 md:p-7 text-white border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
            <div className="absolute -top-16 -right-16 w-64 h-64 bg-red-600/15 rounded-full blur-2xl pointer-events-none" />
            <div className="relative z-10 space-y-1.5">
              <div className="inline-flex items-center space-x-2 font-mono text-[10px] text-slate-400 uppercase tracking-wider">
                <Sparkles className="h-3 w-3 text-red-500" aria-hidden="true" />
                <span>TRUNG TÂM ĐIỀU HÀNH DOANH NGHIỆP UPCAREER</span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 font-mono">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 mr-1 animate-pulse"></span>
                  AI RECRUITMENT ONLINE (100%)
                </span>
              </div>
              <h2 className="text-xl md:text-2xl font-bold tracking-tight text-white">
                Xin chào, {user.fullName}!
              </h2>
              <p className="text-slate-300 text-xs max-w-2xl leading-relaxed">
                Hệ thống Quản lý Tuyển dụng & Nhân sự UpCareer kết nối trực tiếp cơ sở dữ liệu và hệ thống tự động hóa để sàng lọc ứng viên, tạo lịch phỏng vấn và quản trị nhân tài.
              </p>
            </div>

            <div className="relative z-10 flex items-center gap-3 shrink-0 flex-wrap">
              <div className="flex items-center gap-2.5 bg-white/5 px-3.5 py-2 rounded-[8px] border border-white/10 text-xs font-mono">
                <Shield className="h-4 w-4 text-red-500" aria-hidden="true" />
                <div>
                  <span className="text-slate-400 block text-[9px]">VAI TRÒ</span>
                  <span className="font-semibold text-white uppercase text-xs">{user.role}</span>
                </div>
              </div>

              <Link
                href="/"
                target="_blank"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 bg-white/10 hover:bg-white/15 text-white rounded-[8px] text-xs font-medium transition-colors border border-white/15 focus-ring cursor-pointer"
                title="Mở cổng việc làm UpCareer"
              >
                <ExternalLink className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                <span>Cổng UpCareer</span>
              </Link>

              <Link
                href="/recruitment"
                className="flex items-center gap-1.5 px-4 py-2 bg-linear-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white rounded-[8px] text-xs font-semibold transition-all shadow-md hover:shadow-lg focus-ring cursor-pointer"
              >
                <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mở ATS Tuyển dụng</span>
              </Link>
            </div>
          </div>

          {/* Quick Metrics Bento Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Tổng nhân sự */}
            <div className="bg-white p-5 rounded-[12px] border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)] hover-lift flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                    Tổng nhân sự
                  </p>
                  <div className="h-8 w-8 rounded-[6px] bg-[#fafafa] border border-[#ebebeb] text-[#171717] flex items-center justify-center">
                    <Users className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-2 flex min-h-8 items-center justify-between gap-2">
                  <h3 className="text-2xl leading-none font-semibold text-[#171717] tracking-tight">{employees.length}</h3>
                  <span className="inline-flex shrink-0 items-center whitespace-nowrap text-[11px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    <TrendingUp className="h-3 w-3 mr-1" aria-hidden="true" />
                    +8.5%
                  </span>
                </div>
                <p className="text-[10px] font-mono text-[#8f8f8f] mt-1.5">TĂNG TRƯỞNG THÁNG NÀY</p>
              </div>
              <a
                href="#employees"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('employees', 'EMPLOYEES');
                }}
                className="mt-3 pt-2.5 border-t border-[#ebebeb] flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-red-600 transition-colors group cursor-pointer"
                title="Chuyển đến danh sách nhân sự"
              >
                <span className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-slate-400 group-hover:text-red-600 transition-colors" />
                  <span>Xem danh sách nhân sự</span>
                </span>
                <ArrowDown className="h-3.5 w-3.5 text-slate-400 group-hover:text-red-600 group-hover:translate-y-0.5 transition-all" />
              </a>
            </div>

            {/* Card 2: Phòng ban */}
            <div className="bg-white p-5 rounded-[12px] border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)] hover-lift flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                    Phòng ban
                  </p>
                  <div className="h-8 w-8 rounded-[6px] bg-[#fafafa] border border-[#ebebeb] text-[#171717] flex items-center justify-center">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-2 flex min-h-8 items-center justify-between gap-2">
                  <h3 className="text-2xl leading-none font-semibold text-[#171717] tracking-tight">{departments.length}</h3>
                  <span className="shrink-0 whitespace-nowrap text-[11px] font-mono text-[#4d4d4d] bg-[#f2f2f2] px-1.5 py-0.5 rounded border border-[#ebebeb]">
                    Đang hoạt động
                  </span>
                </div>
                <p className="text-[10px] font-mono text-[#8f8f8f] mt-1.5">CƠ CẤU TỔ CHỨC</p>
              </div>
              <a
                href="#departments"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('departments', 'DEPARTMENTS');
                }}
                className="mt-3 pt-2.5 border-t border-[#ebebeb] flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-red-600 transition-colors group cursor-pointer"
                title="Chuyển đến cơ cấu phòng ban"
              >
                <span className="flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-slate-400 group-hover:text-red-600 transition-colors" />
                  <span>Xem cơ cấu phòng ban</span>
                </span>
                <ArrowDown className="h-3.5 w-3.5 text-slate-400 group-hover:text-red-600 group-hover:translate-y-0.5 transition-all" />
              </a>
            </div>

            {/* Card 3: AI Agent */}
            <div className="bg-white p-5 rounded-[12px] border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)] hover-lift flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                    AI Agents
                  </p>
                  <div className="h-8 w-8 rounded-[6px] bg-[#f0fdf4] border border-[#bbf7d0] text-[#166534] flex items-center justify-center">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-2 flex min-h-8 items-center justify-between gap-2">
                  <h3 className="text-2xl leading-none font-semibold text-[#171717] tracking-tight">5 Agents</h3>
                  <span className="inline-flex shrink-0 items-center whitespace-nowrap text-[10px] font-mono font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 mr-1 animate-pulse"></span>
                    ONLINE (ACTIVE)
                  </span>
                </div>
                <p className="text-[10px] font-mono text-[#8f8f8f] mt-1.5">5 TÁC TỬ TỰ ĐỘNG HÓA</p>
              </div>
              <a
                href="#ai-agents-squad"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('ai-agents-squad');
                }}
                className="mt-3 pt-2.5 border-t border-[#ebebeb] flex items-center justify-between text-xs font-semibold text-emerald-700 hover:text-emerald-800 transition-colors group cursor-pointer"
                title="Chuyển đến hệ thống 5 tác tử AI"
              >
                <span className="flex items-center gap-1.5">
                  <Bot className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Xem 5 Tác tử AI</span>
                </span>
                <ArrowDown className="h-3.5 w-3.5 text-emerald-600 group-hover:translate-y-0.5 transition-all" />
              </a>
            </div>

            {/* Card 4: Phòng ban của bạn */}
            <div className="bg-white p-5 rounded-[12px] border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)] hover-lift flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                    Phòng ban của bạn
                  </p>
                  <div className="h-8 w-8 rounded-[6px] bg-[#fafafa] border border-[#ebebeb] text-[#171717] flex items-center justify-center">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-2 flex min-h-8 items-center justify-between gap-2">
                  <h3
                    className="min-w-0 flex-1 truncate text-base leading-5 font-semibold text-[#171717]"
                    title={user.department?.name || 'Chưa phân bổ'}
                  >
                    {user.department?.name || 'Chưa phân bổ'}
                  </h3>
                  <span className="shrink-0 whitespace-nowrap text-[10px] font-mono text-[#4d4d4d] bg-[#f2f2f2] px-1.5 py-0.5 rounded border border-[#ebebeb]">
                    {totalCandidates} Hồ sơ
                  </span>
                </div>
                <p className="text-[10px] font-mono text-[#8f8f8f] mt-1.5">
                  {recruitmentStats ? `ĐIỂM TB: ${recruitmentStats.avgMatchScore}%` : 'ĐỒNG BỘ N8N'}
                </p>
              </div>
              <Link
                href="/recruitment"
                className="mt-3 pt-2.5 border-t border-[#ebebeb] flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-red-600 transition-colors group cursor-pointer"
                title="Mở cổng tuyển dụng ATS"
              >
                <span className="flex items-center gap-1.5">
                  <Briefcase className="h-3.5 w-3.5 text-slate-400 group-hover:text-red-600 transition-colors" />
                  <span>Mở ATS Tuyển dụng</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-red-600 group-hover:translate-x-0.5 transition-all" />
              </Link>
            </div>
          </div>

          <section
            aria-label="Trạng thái Trợ Lý UpCareer và Kho tri thức"
            className="rounded-[12px] border border-indigo-200 bg-white p-5 shadow-[0px_1px_1px_rgba(0,0,0,0.04)]"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Cpu className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                  Trợ Lý UpCareer & Kho Tri Thức Nội Bộ
                </h2>
                <p className="mt-1 text-[11px] text-slate-500">
                  Tổng quan dữ liệu quy chế, câu hỏi thường gặp và hàng đợi phê duyệt dành cho HR
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${
                    aiEngineStatus?.ollamaHealthy
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-700'
                  }`}
                >
                  {aiEngineStatus?.ollamaHealthy ? 'ĐANG HOẠT ĐỘNG' : 'ĐANG KHỞI ĐỘNG'}
                </span>
                <button
                  type="button"
                  onClick={() => void refreshAiStatus()}
                  disabled={aiStatusLoading}
                  aria-label="Làm mới trạng thái Trợ Lý UpCareer"
                  className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${aiStatusLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-slate-500">
                  <Database className="h-3.5 w-3.5" /> Tài liệu quy chế
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {aiEngineStatus?.knowledgeBase.documents ?? '—'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-slate-500">
                  <HelpCircle className="h-3.5 w-3.5" /> Câu hỏi FAQ
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {aiEngineStatus?.knowledgeBase.faqs ?? '—'}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-500">Đề xuất chờ HR duyệt</p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {aiEngineStatus?.pendingApprovals ?? '—'}
                </p>
              </div>
            </div>
          </section>

          {/* AI Agents Squad Grid (5 Agents System) */}
          <div id="ai-agents-squad" className="bg-white rounded-[12px] p-6 border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)]">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#ebebeb]">
              <div>
                <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                  HỆ THỐNG QUẢN TRỊ NHÂN SỰ
                </div>
                <h3 className="text-sm font-semibold text-[#171717] tracking-tight mt-0.5">
                  5 Phân Hệ Quản Trị Nhân Sự Doanh Nghiệp
                </h3>
              </div>
              <span className="font-mono text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-[4px] flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                HỆ THỐNG ĐANG HOẠT ĐỘNG
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {/* Agent 1: Recruitment */}
              <Link
                href="/recruitment"
                className="group p-4 bg-[#fafafa] rounded-[8px] border border-[#ebebeb] hover:border-[#171717]/40 transition-all hover-lift block"
              >
                <div className="flex items-center justify-between mb-2.5">
                  <div className="h-8 w-8 rounded-[6px] bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
                    <UserPlus className="h-4 w-4" />
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-100/70 text-amber-800 border border-amber-200">
                    Tuyển dụng
                  </span>
                </div>
                <h4 className="text-xs font-semibold text-[#171717] group-hover:text-[#0070f3] transition-colors flex items-center justify-between">
                  Tuyển Dụng & Ứng Viên (ATS)
                  <ArrowRight className="h-3 w-3 text-[#8f8f8f] group-hover:translate-x-0.5 transition-transform" />
                </h4>
                <p className="text-[11px] text-[#4d4d4d] mt-1 line-clamp-2 leading-relaxed">
                  Đăng tin tuyển dụng, trích xuất kỹ năng CV & lên lịch phỏng vấn tự động.
                </p>
                <div className="mt-3 pt-2 border-t border-[#ebebeb] flex items-center justify-between text-[10px] font-mono text-emerald-600">
                  <span>TRẠNG THÁI</span>
                  <span className="font-semibold">Hoạt động tự động</span>
                </div>
              </Link>

              {/* Agent 2: Onboarding */}
              <Link
                href="/onboarding"
                className="group p-4 bg-[#fafafa] rounded-[8px] border border-[#ebebeb] hover:border-[#171717]/40 transition-all hover-lift block"
              >
                <div className="flex items-center justify-between mb-2.5">
                  <div className="h-8 w-8 rounded-[6px] bg-cyan-50 text-cyan-700 border border-cyan-200 flex items-center justify-center">
                    <Compass className="h-4 w-4" />
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-100/70 text-cyan-800 border border-cyan-200">
                    Hội nhập
                  </span>
                </div>
                <h4 className="text-xs font-semibold text-[#171717] group-hover:text-[#0070f3] transition-colors flex items-center justify-between">
                  AI Onboarding Agent
                  <ArrowRight className="h-3 w-3 text-[#8f8f8f] group-hover:translate-x-0.5 transition-transform" />
                </h4>
                <p className="text-[11px] text-[#4d4d4d] mt-1 line-clamp-2 leading-relaxed">
                  Theo dõi tiến độ hội nhập nhân sự mới, cấp phát tài khoản IT & hỗ trợ tuần đầu.
                </p>
                <div className="mt-3 pt-2 border-t border-[#ebebeb] flex items-center justify-between text-[10px] font-mono text-emerald-600">
                  <span>TRẠNG THÁI</span>
                  <span className="font-semibold">Hoạt động (Onboarding)</span>
                </div>
              </Link>

              {/* Agent 3: Performance */}
              <Link
                href="/performance"
                className="group p-4 bg-[#fafafa] rounded-[8px] border border-[#ebebeb] hover:border-[#171717]/40 transition-all hover-lift block"
              >
                <div className="flex items-center justify-between mb-2.5">
                  <div className="h-8 w-8 rounded-[6px] bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
                    <TrendingUp className="h-4 w-4" />
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-100/70 text-emerald-800 border border-emerald-200">
                    Hiệu suất
                  </span>
                </div>
                <h4 className="text-xs font-semibold text-[#171717] group-hover:text-[#0070f3] transition-colors flex items-center justify-between">
                  AI Performance Agent
                  <ArrowRight className="h-3 w-3 text-[#8f8f8f] group-hover:translate-x-0.5 transition-transform" />
                </h4>
                <p className="text-[11px] text-[#4d4d4d] mt-1 line-clamp-2 leading-relaxed">
                  Thu thập phản hồi 360 độ, theo dõi tiến độ mục tiêu & báo cáo KPI.
                </p>
                <div className="mt-3 pt-2 border-t border-[#ebebeb] flex items-center justify-between text-[10px] font-mono text-emerald-600">
                  <span>TRẠNG THÁI</span>
                  <span className="font-semibold">Hoạt động (KPI & 360°)</span>
                </div>
              </Link>

              {/* Agent 4: Training */}
              <Link
                href="/training"
                className="group p-4 bg-[#fafafa] rounded-[8px] border border-[#ebebeb] hover:border-[#171717]/40 transition-all hover-lift block"
              >
                <div className="flex items-center justify-between mb-2.5">
                  <div className="h-8 w-8 rounded-[6px] bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
                    <GraduationCap className="h-4 w-4" />
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-100/70 text-indigo-800 border border-indigo-200">
                    Đào tạo
                  </span>
                </div>
                <h4 className="text-xs font-semibold text-[#171717] group-hover:text-[#0070f3] transition-colors flex items-center justify-between">
                  AI Training & Skills Agent
                  <ArrowRight className="h-3 w-3 text-[#8f8f8f] group-hover:translate-x-0.5 transition-transform" />
                </h4>
                <p className="text-[11px] text-[#4d4d4d] mt-1 line-clamp-2 leading-relaxed">
                  Đánh giá khoảng cách kỹ năng (Radar Chart), quản lý chứng chỉ & hạn cấp.
                </p>
                <div className="mt-3 pt-2 border-t border-[#ebebeb] flex items-center justify-between text-[10px] font-mono text-emerald-600">
                  <span>TRẠNG THÁI</span>
                  <span className="font-semibold">Hoạt động (Radar & Certs)</span>
                </div>
              </Link>

              {/* Agent 5: Employee Engagement (Nguyen's) */}
              <Link
                href="/engagement"
                className="group p-4 bg-[#fafafa] rounded-[8px] border border-[#ebebeb] hover:border-[#171717]/40 transition-all hover-lift block"
              >
                <div className="flex items-center justify-between mb-2.5">
                  <div className="h-8 w-8 rounded-[6px] bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center">
                    <Heart className="h-4 w-4" />
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-100/70 text-rose-800 border border-rose-200">
                    Gắn kết & Wellbeing
                  </span>
                </div>
                <h4 className="text-xs font-semibold text-[#171717] group-hover:text-rose-600 transition-colors flex items-center justify-between">
                  AI Employee Engagement
                  <ArrowRight className="h-3 w-3 text-[#8f8f8f] group-hover:translate-x-0.5 transition-transform" />
                </h4>
                <p className="text-[11px] text-[#4d4d4d] mt-1 line-clamp-2 leading-relaxed">
                  Khảo sát định kỳ, phân tích cảm xúc tự động, duyệt bán tự động Wellbeing & eNPS.
                </p>
                <div className="mt-3 pt-2 border-t border-[#ebebeb] flex items-center justify-between text-[10px] font-mono text-emerald-600">
                  <span>TRẠNG THÁI</span>
                  <span className="font-semibold">Hoạt động tự động</span>
                </div>
              </Link>
            </div>
          </div>


          {/* Candidate Funnel Flow Mini-Widget (ui-ux-pro-max Chart Spec - 100% Dynamic Synced) */}
          <div className="bg-white rounded-[12px] p-5 border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-[#ebebeb]">
              <div>
                <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                  TIẾN ĐỘ PHỄU TUYỂN DỤNG
                </div>
                <h3 className="text-sm font-semibold text-[#171717] tracking-tight mt-0.5">
                  Phễu Tuyển Dụng & Sàng Lọc AI (5 Giai đoạn Đồng Bộ)
                </h3>
              </div>
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline-flex items-center text-[11px] font-mono text-[#4d4d4d] bg-[#f2f2f2] px-2 py-0.5 rounded border border-[#ebebeb]">
                  Điểm AI Trung Bình: <strong className="text-[#171717] ml-1">{recruitmentStats?.avgMatchScore ?? 0}%</strong>
                </span>
                <Link
                  href="/recruitment"
                  className="inline-flex items-center space-x-1 text-xs font-semibold text-red-600 hover:text-red-700 hover:underline cursor-pointer"
                >
                  <span>Xem chi tiết ATS</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {dynamicFunnelStages.map((stage, idx) => (
                <div
                  key={stage.name}
                  className="p-3 rounded-[8px] bg-[#fafafa] border border-[#ebebeb] relative overflow-hidden group hover:border-red-500/40 transition-colors"
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#4d4d4d] mb-1">
                    <span className="font-semibold text-[#171717] truncate">{stage.name}</span>
                    <span className="text-[10px] text-[#8f8f8f]">{stage.rate}</span>
                  </div>
                  <div className="text-lg font-semibold text-[#171717] tracking-tight">{stage.count}</div>
                  <div className="w-full bg-[#ebebeb] h-1.5 rounded-full mt-2 overflow-hidden">
                    <div
                      className={`h-full ${stage.color} rounded-full transition-all duration-300`}
                      style={{ width: stage.rate }}
                    ></div>
                  </div>
                  <p className="text-[9px] font-mono text-[#8f8f8f] mt-1.5 truncate" title={stage.desc}>
                    {idx === 0 ? 'Tổng hồ sơ' : `Tỷ lệ: ${stage.rate}`}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* AI Agent Section - Spotlight Live Agent */}
          <div>
            <div className="mb-3.5 flex items-center justify-between">
              <div>
                <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                  HỆ THỐNG TỰ ĐỘNG HÓA
                </div>
                <h3 className="text-sm font-semibold text-[#171717] tracking-tight mt-0.5">
                  Tác Tử AI Tuyển Dụng Thông Minh (Live Agent)
                </h3>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-mono font-medium">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
                </span>
                1 Tác Tử Đang Hoạt Động (100% ONLINE)
              </span>
            </div>

            <div className="bg-white rounded-[12px] p-6 border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)] hover:border-slate-300 transition-all">
              <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5 pb-5 border-b border-[#ebebeb]">
                <div className="flex items-start gap-4">
                  <div className="h-12 w-12 rounded-[10px] bg-linear-to-br from-red-600 to-rose-700 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Briefcase className="h-6 w-6 text-white" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href="/recruitment"
                        className="text-base font-semibold text-[#171717] hover:text-red-600 transition-colors inline-flex items-center gap-1.5 group"
                      >
                        <span>AI Recruitment Agent</span>
                        <ArrowUpRight className="h-4 w-4 text-[#8f8f8f] group-hover:text-red-600 group-hover:translate-x-0.5 transition-all" aria-hidden="true" />
                      </Link>
                      <span className="font-mono text-[10px] font-medium text-[#4d4d4d] bg-[#f2f2f2] px-2 py-0.5 rounded-[4px] border border-[#ebebeb]">
                        Cốt lõi
                      </span>
                      <span className="font-mono text-[10px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-[4px] border border-emerald-200">
                        Hoạt động 100%
                      </span>
                    </div>
                    <p className="text-xs text-[#4d4d4d] mt-1.5 max-w-2xl leading-relaxed">
                      Phân tích CV ứng viên, trích xuất bằng chứng từ hồ sơ, chấm điểm minh bạch và duyệt bán tự động trước khi xếp lịch phỏng vấn Google Meet.
                    </p>
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-mono text-[#8f8f8f]">
                      <span>Tác vụ:</span>
                      <span className="text-[#171717] font-medium">{agents[0].tasksCount}</span>
                    </div>
                  </div>
                </div>

                <Link
                  href="/recruitment"
                  className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-[6px] transition-colors shadow-xs focus-ring cursor-pointer group"
                >
                  <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mở ATS Tuyển dụng</span>
                  <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                </Link>
              </div>

              {/* 3 Live Connected Workflows */}
              <div className="pt-5">
                <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider mb-3">
                  CÁC QUY TRÌNH TỰ ĐỘNG HÓA TUYỂN DỤNG ĐANG KÍCH HOẠT
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-[8px] bg-[#fafafa] border border-[#ebebeb] hover:border-red-500/40 transition-colors">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-mono text-[11px] font-bold text-red-600">TRÍCH XUẤT CV</span>
                      <span className="inline-flex items-center text-[9px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 mr-1 animate-pulse"></span>
                        ONLINE
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#171717]">Trích xuất & Chấm điểm CV</p>
                    <p className="text-[11px] text-[#8f8f8f] mt-1 leading-snug">
                      Phân tích hồ sơ PDF, trích xuất dẫn chứng thực tế & chấm điểm phù hợp (0–100%).
                    </p>
                  </div>

                  <div className="p-3.5 rounded-[8px] bg-[#fafafa] border border-[#ebebeb] hover:border-red-500/40 transition-colors">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-mono text-[11px] font-bold text-red-600">XẾP LỊCH MEET</span>
                      <span className="inline-flex items-center text-[9px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 mr-1 animate-pulse"></span>
                        ONLINE
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#171717]">Xếp lịch Phỏng vấn & Meet</p>
                    <p className="text-[11px] text-[#8f8f8f] mt-1 leading-snug">
                      Tự động sinh Google Meet URL và gửi email thông báo kèm thời gian phỏng vấn.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-[8px] bg-[#fafafa] border border-[#ebebeb] hover:border-red-500/40 transition-colors">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-mono text-[11px] font-bold text-red-600">KHO NHÂN TÀI</span>
                      <span className="inline-flex items-center text-[9px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 mr-1 animate-pulse"></span>
                        ONLINE
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#171717]">Kho Nhân Tài & Thông Báo</p>
                    <p className="text-[11px] text-[#8f8f8f] mt-1 leading-snug">
                      Phân bổ tầng Talent Pool (Priority/Retained/General) và gửi thư động viên lịch thiệp.
                    </p>
                  </div>
                </div>

                {/* Sub-status bar */}
                <div className="mt-4 pt-3 border-t border-[#ebebeb] flex flex-wrap items-center justify-between text-xs font-mono text-[11px] text-[#8f8f8f]">
                  <div className="flex items-center gap-4">
                    <span>TỔNG HỒ SƠ ĐÃ XỬ LÝ: <strong className="text-[#171717]">{totalCandidates}</strong></span>
                    <span>ĐIỂM TRUNG BÌNH: <strong className="text-[#171717]">{recruitmentStats?.avgMatchScore ?? 0}%</strong></span>
                  </div>
                  <div className="flex items-center gap-1.5 text-emerald-700">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
                    </span>
                    <span>ĐÃ ĐỒNG BỘ CSDL VÀ HỆ THỐNG THỜI GIAN THỰC</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Hoạt Động Tuyển Dụng AI & n8n Gần Nhất (Recent Live Stream) */}
          {recruitmentStats?.recentEvaluations && recruitmentStats.recentEvaluations.length > 0 && (
            <div className="bg-white rounded-[12px] p-5 border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-[#ebebeb]">
                <div>
                  <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                    THẨM ĐỊNH HỒ SƠ TỰ ĐỘNG
                  </div>
                  <h3 className="text-sm font-semibold text-[#171717] tracking-tight mt-0.5">
                    Hồ Sơ Được Thẩm Định Gần Nhất (Bán Tự Động)
                  </h3>
                </div>
                <Link
                  href="/recruitment"
                  className="inline-flex items-center space-x-1 text-xs font-medium text-[#0070f3] hover:underline cursor-pointer"
                >
                  <span>Mở ATS Tuyển dụng</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {recruitmentStats.recentEvaluations.map((item) => {
                  const score = item.matchScore ?? 0;
                  const scoreBadgeClass =
                    score >= 80
                      ? 'bg-[#f0fdf4] text-[#166534] border-[#bbf7d0]'
                      : score >= 50
                      ? 'bg-[#fefce8] text-[#854d0e] border-[#fef08a]'
                      : 'bg-[#fef2f2] text-[#991b1b] border-[#fecaca]';

                  const stageLabel =
                    item.stage === 'REJECTED' ? 'Đã từ chối' :
                    item.stage === 'NEEDS_REVIEW' ? 'Cần HR xem xét' :
                    item.stage === 'FAILED' ? 'Lỗi xử lý' :
                    item.stage === 'INTERVIEW'
                      ? 'Lịch Meet'
                      : item.stage === 'TALENT_POOL'
                      ? item.poolTier === 'PRIORITY_TALENT_POOL'
                        ? 'Kho Tiềm Năng (Priority)'
                        : item.poolTier === 'RETAINED_TALENT_POOL'
                        ? 'Kho Lưu Giữ (Retained)'
                        : 'Kho Nhân Tài (General)'
                      : item.stage === 'PENDING'
                      ? 'Chờ Thẩm Định'
                      : 'AI Đã Chấm Điểm';

                  const stageColor =
                    item.stage === 'INTERVIEW'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : item.stage === 'TALENT_POOL'
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      : item.stage === 'PENDING'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-sky-50 text-sky-700 border-sky-200';

                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-[8px] bg-[#fafafa] border border-[#ebebeb] hover:border-[#171717]/40 transition-colors flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded-[4px] border ${stageColor}`}
                          >
                            {stageLabel}
                          </span>
                          <span
                            className={`font-mono text-xs px-2 py-0.5 rounded-[4px] font-semibold border ${scoreBadgeClass}`}
                          >
                            {item.matchScore==null?'Chưa có điểm':score+'% Phù hợp'}
                          </span>
                        </div>
                        <h4 className="text-xs font-semibold text-[#171717]">{item.name}</h4>
                        <p className="text-[11px] text-[#4d4d4d]">{item.jobTitle}</p>
                        <p className="text-[10px] text-[#8f8f8f] font-mono truncate">{item.email}</p>

                        {item.skills && item.skills.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-2.5">
                            {item.skills.map((skill) => (
                              <span
                                key={skill}
                                className="px-1.5 py-0.5 rounded bg-white border border-[#ebebeb] text-[9px] font-mono text-[#4d4d4d]"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-[#ebebeb] flex items-center justify-between text-[10px] font-mono text-[#8f8f8f]">
                        <span>{formatRelativeTime(item.updatedAt)}</span>
                        <Link
                          href="/recruitment"
                          className="text-[#0070f3] hover:underline flex items-center gap-1 cursor-pointer font-sans"
                        >
                          <span>Chi tiết</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick Navigation & View Switcher Bar for Lower Views (Nhân sự & Phòng ban) */}
          <div className="bg-white rounded-[12px] p-3 border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider mr-1 hidden sm:inline">
                CHUYỂN VIEW:
              </span>
              <button
                onClick={() => setActiveBottomView('ALL')}
                className={`px-3 py-1.5 rounded-[6px] text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeBottomView === 'ALL'
                    ? 'bg-[#171717] text-white shadow-xs'
                    : 'bg-[#fafafa] text-[#4d4d4d] border border-[#ebebeb] hover:bg-[#f2f2f2]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Tất cả</span>
              </button>
              <button
                onClick={() => {
                  setActiveBottomView('EMPLOYEES');
                  scrollToSection('employees');
                }}
                className={`px-3 py-1.5 rounded-[6px] text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeBottomView === 'EMPLOYEES'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-[#fafafa] text-[#4d4d4d] border border-[#ebebeb] hover:bg-[#f2f2f2]'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Danh sách Nhân sự ({employees.length})</span>
              </button>
              <button
                onClick={() => {
                  setActiveBottomView('DEPARTMENTS');
                  scrollToSection('departments');
                }}
                className={`px-3 py-1.5 rounded-[6px] text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeBottomView === 'DEPARTMENTS'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-[#fafafa] text-[#4d4d4d] border border-[#ebebeb] hover:bg-[#f2f2f2]'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Cơ cấu Phòng ban ({departments.length})</span>
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs font-mono text-[#8f8f8f]">
              <span className="hidden md:inline">Đang xem:</span>
              <strong className="text-[#171717]">
                {activeBottomView === 'ALL'
                  ? `${employees.length} Nhân sự • ${departments.length} Phòng ban`
                  : activeBottomView === 'EMPLOYEES'
                  ? `${filteredEmployees.length} Nhân sự`
                  : `${departments.length} Phòng ban`}
              </strong>
            </div>
          </div>

          {/* Employee Directory Table UX */}
          {(activeBottomView === 'ALL' || activeBottomView === 'EMPLOYEES') && (
            <div id="employees" className="bg-white rounded-[12px] border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)] overflow-hidden">
              <div className="p-5 border-b border-[#ebebeb] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                      NHÂN SỰ
                    </div>
                    <h3 className="text-sm font-semibold text-[#171717] tracking-tight mt-0.5">
                      Danh Sách Nhân Sự Tổ Chức
                    </h3>
                  </div>

                  {/* Search Input with Clear Button */}
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8f8f8f]" aria-hidden="true" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Tìm nhân viên theo tên, email..."
                      className="pl-8 pr-8 py-1.5 bg-white border border-[#ebebeb] rounded-[6px] text-xs text-[#171717] placeholder-[#8f8f8f] focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 w-64 md:w-72 transition-colors shadow-[0px_1px_1px_rgba(0,0,0,0.04)] focus-ring"
                      aria-label="Tìm kiếm nhân viên"
                    />
                    {searchTerm && (
                      <button
                        onClick={() => setSearchTerm('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8f8f8f] hover:text-[#171717] cursor-pointer"
                        aria-label="Xóa từ khóa tìm kiếm"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Department & Approval Status Quick Filter Pills */}
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  <span className="text-[10px] font-mono text-[#8f8f8f] mr-1 flex items-center gap-1">
                    <Filter className="h-3 w-3" aria-hidden="true" />
                    BỘ LỌC:
                  </span>
                  <button
                    onClick={() => {
                      setStatusFilter('ALL');
                      setSelectedDeptFilter('ALL');
                    }}
                    className={`px-2.5 py-1 rounded-[6px] text-xs font-mono transition-colors cursor-pointer ${
                      statusFilter === 'ALL' && selectedDeptFilter === 'ALL'
                        ? 'bg-[#171717] text-white font-medium'
                        : 'bg-[#fafafa] text-[#4d4d4d] border border-[#ebebeb] hover:bg-[#f2f2f2]'
                    }`}
                  >
                    Tất cả ({employees.length})
                  </button>
                  <button
                    onClick={() =>
                      setStatusFilter((prev) => (prev === 'PENDING' ? 'ALL' : 'PENDING'))
                    }
                    className={`px-2.5 py-1 rounded-[6px] text-xs font-mono transition-colors cursor-pointer ${
                      statusFilter === 'PENDING'
                        ? 'bg-amber-600 text-white font-medium shadow-xs'
                        : pendingEmployeesCount > 0
                          ? 'bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100 font-semibold'
                          : 'bg-[#fafafa] text-[#4d4d4d] border border-[#ebebeb] hover:bg-[#f2f2f2]'
                    }`}
                  >
                    Chờ HR duyệt ({pendingEmployeesCount})
                  </button>
                  {departments.map((dept) => {
                    const isSelected = selectedDeptFilter === dept.id;
                    const count = employees.filter((e) => e.department?.id === dept.id).length;
                    return (
                      <button
                        key={dept.id}
                        onClick={() => setSelectedDeptFilter(isSelected ? 'ALL' : dept.id)}
                        className={`px-2.5 py-1 rounded-[6px] text-xs font-mono transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-red-600 text-white font-medium shadow-xs'
                            : 'bg-[#fafafa] text-[#4d4d4d] border border-[#ebebeb] hover:bg-[#f2f2f2]'
                        }`}
                      >
                        {dept.name} ({count})
                      </button>
                    );
                  })}
                </div>

                {userActionNotice && (
                  <div
                    className={`rounded-lg px-3 py-2 text-xs font-medium border flex items-center justify-between ${
                      userActionNotice.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    <span>{userActionNotice.text}</span>
                    <button
                      type="button"
                      onClick={() => setUserActionNotice(null)}
                      className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                      aria-label="Đóng thông báo"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#fafafa] text-[#8f8f8f] font-mono text-[10px] uppercase tracking-wider border-b border-[#ebebeb]">
                    <tr>
                      <th className="px-5 py-2.5">Họ và tên</th>
                      <th className="px-5 py-2.5">Email</th>
                      <th className="px-5 py-2.5">Vai trò</th>
                      <th className="px-5 py-2.5">Phòng ban</th>
                      <th className="px-5 py-2.5 text-center">Trạng thái</th>
                      <th className="px-5 py-2.5 text-right">Duyệt / Quản lý</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ebebeb]">
                    {paginatedEmployees.map((emp) => (
                      <tr
                        key={emp.id}
                        className={`hover:bg-[#fafafa] transition-colors ${
                          !emp.isActive ? 'bg-amber-50/40' : ''
                        }`}
                      >
                        <td className="px-5 py-3 font-medium text-[#171717]">
                          <div className="flex items-center space-x-2">
                            <div className="h-6 w-6 rounded-[4px] bg-[#171717] text-white flex items-center justify-center font-bold text-[10px] uppercase">
                              {emp.fullName ? emp.fullName[0] : 'U'}
                            </div>
                            <span>{emp.fullName}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3 font-mono text-[#4d4d4d] text-[11px]">{emp.email}</td>
                        <td className="px-5 py-3">
                          <span
                            className={`font-mono text-[10px] px-1.5 py-0.5 rounded-[4px] border ${getRoleBadge(
                              emp.role
                            )}`}
                          >
                            {emp.role}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-[#4d4d4d]">
                          {emp.department?.name || <span className="text-[#8f8f8f] font-mono">Chưa phân bổ</span>}
                        </td>
                        <td className="px-5 py-3 text-center">
                          {emp.isActive ? (
                            <span className="font-mono text-[10px] text-[#166534] bg-[#f0fdf4] border border-[#bbf7d0] px-2 py-0.5 rounded-[4px]">
                              ACTIVE
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-[4px] font-semibold">
                              CHỜ HR DUYỆT
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {emp.role === 'HR' ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#8f8f8f]">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              Quản trị (Bảo vệ)
                            </span>
                          ) : !emp.isActive ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={userActionBusyId === emp.id}
                                onClick={() => void handleApproveUser(emp)}
                                className="px-2.5 py-1 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                Duyệt
                              </button>
                              <button
                                type="button"
                                disabled={userActionBusyId === emp.id}
                                onClick={() => void handleRejectPendingUser(emp)}
                                className="px-2 py-1 rounded-[5px] border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                Từ chối
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={userActionBusyId === emp.id}
                                onClick={() => void handleDeactivateUser(emp)}
                                className="px-2 py-1 rounded-[5px] border border-[#ebebeb] bg-white hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200 text-[#4d4d4d] text-[11px] font-medium disabled:opacity-50 cursor-pointer"
                              >
                                Tạm khóa
                              </button>
                              <button
                                type="button"
                                disabled={userActionBusyId === emp.id}
                                onClick={() => void handleDeleteUser(emp)}
                                className="px-2 py-1 rounded-[5px] border border-rose-200 bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 text-[11px] font-semibold disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                Xóa
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filteredEmployees.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center">
                          <div className="max-w-xs mx-auto space-y-2">
                            <div className="h-9 w-9 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                              <Search className="h-4 w-4" aria-hidden="true" />
                            </div>
                            <p className="font-mono text-xs text-[#8f8f8f]">
                              Không tìm thấy nhân sự
                            </p>
                            <p className="text-xs text-[#4d4d4d]">
                              Không tìm thấy nhân viên nào phù hợp với bộ lọc hiện tại.
                            </p>
                            {(searchTerm || selectedDeptFilter !== 'ALL') && (
                              <button
                                onClick={() => {
                                  setSearchTerm('');
                                  setSelectedDeptFilter('ALL');
                                }}
                                className="text-xs font-mono text-[#0070f3] hover:underline cursor-pointer pt-1 block mx-auto"
                              >
                                Xóa bộ lọc để xem tất cả
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {totalEmployeePages > 1 && (
                <div className="p-4 border-t border-[#ebebeb] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs bg-white">
                  <div className="text-[#8f8f8f] font-mono text-[11px]">
                    Hiển thị {(employeePage - 1) * EMPLOYEES_PER_PAGE + 1} -{' '}
                    {Math.min(employeePage * EMPLOYEES_PER_PAGE, filteredEmployees.length)} trên tổng số{' '}
                    {filteredEmployees.length} nhân sự
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setEmployeePage((p) => Math.max(1, p - 1))}
                      disabled={employeePage === 1}
                      className="px-2.5 py-1 rounded-[6px] border border-[#ebebeb] text-xs font-mono text-[#4d4d4d] hover:bg-[#fafafa] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
                      aria-label="Trang trước"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Trước</span>
                    </button>

                    {Array.from({ length: totalEmployeePages }, (_, i) => i + 1).map((page) => (
                      <button
                        key={page}
                        onClick={() => setEmployeePage(page)}
                        className={`h-7 w-7 rounded-[6px] text-xs font-mono font-medium transition-colors cursor-pointer ${
                          employeePage === page
                            ? 'bg-[#171717] text-white'
                            : 'border border-[#ebebeb] text-[#4d4d4d] hover:bg-[#fafafa]'
                        }`}
                        aria-label={`Trang ${page}`}
                      >
                        {page}
                      </button>
                    ))}

                    <button
                      onClick={() => setEmployeePage((p) => Math.min(totalEmployeePages, p + 1))}
                      disabled={employeePage === totalEmployeePages}
                      className="px-2.5 py-1 rounded-[6px] border border-[#ebebeb] text-xs font-mono text-[#4d4d4d] hover:bg-[#fafafa] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
                      aria-label="Trang sau"
                    >
                      <span>Sau</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Departments Grid */}
          {(activeBottomView === 'ALL' || activeBottomView === 'DEPARTMENTS') && (
            <div id="departments" className="bg-white rounded-[12px] p-6 border border-[#ebebeb] shadow-[0px_1px_1px_rgba(0,0,0,0.04)]">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div className="font-mono text-[10px] font-medium text-[#8f8f8f] uppercase tracking-wider">
                    PHÒNG BAN
                  </div>
                  <h3 className="text-sm font-semibold text-[#171717] tracking-tight mt-0.5">
                    Cơ Cấu Phòng Ban
                  </h3>
                </div>
                <span className="font-mono text-[10px] font-medium text-[#171717] bg-[#f2f2f2] border border-[#ebebeb] px-2 py-0.5 rounded-[4px]">
                  {departments.length} PHÒNG BAN
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {departments.map((dept) => (
                  <div
                    key={dept.id}
                    className="p-4 bg-[#fafafa] rounded-[8px] border border-[#ebebeb] hover:border-[#171717]/40 transition-colors hover-lift"
                  >
                    <p className="text-xs font-semibold text-[#171717] truncate">{dept.name}</p>
                    <p className="text-[11px] text-[#4d4d4d] mt-1 line-clamp-2 leading-relaxed">
                      {dept.description || 'Không có mô tả'}
                    </p>
                    <div className="mt-3 pt-2 border-t border-[#ebebeb] flex items-center justify-between text-[10px] font-mono text-[#8f8f8f]">
                      <span>NHÂN SỰ</span>
                      <strong className="text-[#171717] font-semibold">{dept._count?.users ?? 0} người</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      <Footer />
    </div>
  );
}
