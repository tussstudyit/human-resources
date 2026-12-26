'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/lib/api';
import {
  Lock,
  Mail,
  User,
  Building,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Shield,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';

interface Department {
  id: string;
  name: string;
}

export default function RegisterPage() {
  const router = useRouter();
  const { register, error, clearError } = useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  useEffect(() => {
    api
      .get('/departments')
      .then((res) => {
        setDepartments(res.data);
        if (res.data.length > 0) {
          setDepartmentId(res.data[0].id);
        }
      })
      .catch((err) => console.error('Lỗi tải departments:', err));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setPendingNotice(null);
    setIsSubmitting(true);
    try {
      const res = await register({
        email,
        password,
        fullName,
        role: 'EMPLOYEE',
        departmentId: departmentId || undefined,
      });
      if (res?.pendingApproval) {
        setPendingNotice(res.message);
      } else {
        router.push('/');
      }
    } catch {
      // Handled by store
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full bg-[#0F172A] flex flex-col items-center justify-center p-4 font-sans relative overflow-hidden selection:bg-red-600 selection:text-white">
      {/* Subtle tech background grid pattern & ambient glow from TopDev Hero */}
      <div
        className="absolute inset-0 opacity-15 pointer-events-none"
        style={{
          backgroundImage: `radial-gradient(#ffffff 1px, transparent 1px)`,
          backgroundSize: '24px 24px',
        }}
        aria-hidden="true"
      />
      <div className="absolute -top-32 -right-32 w-96 h-96 bg-red-600/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -left-32 w-96 h-96 bg-rose-600/15 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-lg bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-7 md:p-8 space-y-6">
        {/* Header */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Link href="/" className="inline-flex items-center space-x-2.5 group">
              <div className="w-9 h-9 rounded-lg bg-linear-to-br from-red-600 to-rose-700 flex items-center justify-center text-white font-extrabold text-lg shadow-xs group-hover:scale-105 transition-transform">
                <span className="font-mono tracking-tighter text-white">&lt;/&gt;</span>
              </div>
              <div>
                <span className="font-extrabold text-base text-slate-900 tracking-tight block leading-tight">
                  <span className="text-red-600">UP</span>CAREER <span className="text-slate-700 font-semibold text-sm">HR Platform</span>
                </span>
                <span className="font-mono text-[9px] text-slate-400 uppercase tracking-wider block">
                  Hệ Sinh Thái Nhân Sự & Tuyển Dụng
                </span>
              </div>
            </Link>

            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 mr-1 animate-pulse" />
              NHÂN VIÊN
            </span>
          </div>

          <div className="pt-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Đăng ký tài khoản Nhân viên
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Sau khi đăng ký, tài khoản cần <strong>Bộ phận HR phê duyệt</strong> trước khi đăng nhập vào không gian nội bộ (ứng viên nộp CV không cần đăng ký tài khoản).
            </p>
          </div>
        </div>

        {/* Pending HR Approval Success State */}
        {pendingNotice && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-3 text-xs text-emerald-900">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-sm text-emerald-950">
                  Đã gửi yêu cầu đăng ký — Chờ HR phê duyệt
                </p>
                <p className="leading-relaxed text-emerald-800">{pendingNotice}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                href="/"
                className="inline-flex items-center px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition"
              >
                Về trang chủ
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center px-3.5 py-2 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 font-semibold transition"
              >
                Tới trang đăng nhập
              </Link>
            </div>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="p-3 bg-[#fef2f2] border border-[#fecaca] rounded-[8px] flex items-center justify-between text-xs text-[#991b1b] animate-shake">
            <div className="flex items-center space-x-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#dc2626]" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              className="text-[#991b1b] hover:text-[#171717] p-1 cursor-pointer"
              aria-label="Đóng thông báo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#171717] mb-1.5">
              Họ và tên
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-3 h-4 w-4 text-[#8f8f8f]" aria-hidden="true" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="w-full pl-10 pr-4 py-2.5 bg-white text-[#171717] placeholder:text-[#8f8f8f] border border-[#ebebeb] rounded-[8px] text-xs font-medium focus-ring transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#171717] mb-1.5">
              Email công việc
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-3 h-4 w-4 text-[#8f8f8f]" aria-hidden="true" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@company.com"
                className="w-full pl-10 pr-4 py-2.5 bg-white text-[#171717] placeholder:text-[#8f8f8f] border border-[#ebebeb] rounded-[8px] text-xs font-medium focus-ring transition"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-[#171717]">
                Mật khẩu
              </label>
              <span className="text-[10px] font-mono text-[#8f8f8f]">
                Tối thiểu 6 ký tự
              </span>
            </div>
            <div className="relative">
              <Lock className="absolute left-3.5 top-3 h-4 w-4 text-[#8f8f8f]" aria-hidden="true" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-10 py-2.5 bg-white text-[#171717] placeholder:text-[#8f8f8f] border border-[#ebebeb] rounded-[8px] text-xs font-medium focus-ring transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-[#666666] hover:text-[#171717] rounded-r-[8px] transition cursor-pointer"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                aria-pressed={showPassword}
                title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#171717] mb-1.5">
              Phòng ban
            </label>
            <div className="relative">
              <Building className="absolute left-3.5 top-3 h-4 w-4 text-[#8f8f8f]" aria-hidden="true" />
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full pl-10 pr-3 py-2.5 bg-white text-[#171717] border border-[#ebebeb] rounded-[8px] text-xs font-medium focus-ring transition cursor-pointer"
              >
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-[8px] bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
            <Shield className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Tài khoản tạo mới mặc định có vai trò <strong>Nhân viên (EMPLOYEE)</strong>. Bộ phận HR vui lòng đăng nhập bằng tài khoản công ty đã được cấp.
            </span>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full mt-2 py-3 bg-linear-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white rounded-lg text-xs font-semibold shadow-md hover:shadow-lg flex items-center justify-center space-x-2 transition-all disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed focus-ring"
          >
            <span>{isSubmitting ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}</span>
            {isSubmitting ? (
              <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <ArrowRight className="h-3.5 w-3.5" />
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
          Đã có tài khoản?{' '}
          <Link href="/login" className="text-red-600 font-bold hover:underline cursor-pointer">
            Đăng nhập tại đây
          </Link>
        </div>
      </div>
    </div>
  );
}
