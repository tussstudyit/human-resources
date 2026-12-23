'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { Lock, LogIn } from 'lucide-react';
import { useAuthStore, Role } from '@/store/useAuthStore';
import { Header } from '@/components/topdev/Header';
import Footer from '@/components/topdev/Footer';

interface RoleGuardProps {
  allowedRoles: Role[];
  pageTitle: string;
  hrRedirectMessage?: string;
  employeeRedirectMessage?: string;
  children: React.ReactNode;
}

export const RoleGuard: React.FC<RoleGuardProps> = ({
  allowedRoles,
  pageTitle,
  hrRedirectMessage,
  employeeRedirectMessage,
  children,
}) => {
  const { user, isAuthenticated, isInitialized, initAuth } = useAuthStore();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  if (!isInitialized) {
    return (
      <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans">
        <Header />
        <main className="flex-1 flex items-center justify-center p-8">
          <div className="flex items-center gap-3 text-slate-500 text-sm font-semibold">
            <span className="h-4 w-4 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin" />
            <span>Đang xác thực phân quyền truy cập...</span>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans">
        <Header />
        <main className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 mb-4 shadow-xs">
            <LogIn className="w-6 h-6" />
          </div>
          <div className="font-mono text-[11px] text-indigo-600 font-bold uppercase tracking-wider mb-1">
            401 — Yêu Cầu Xác Thực Nội Bộ
          </div>
          <h2 className="text-xl font-bold tracking-tight mb-2 text-slate-900">
            Vui Lòng Đăng Nhập Để Truy Cập "{pageTitle}"
          </h2>
          <p className="text-xs text-slate-600 max-w-md mb-6 leading-relaxed">
            Khu vực này thuộc hệ thống quản trị nội bộ UpCareer và được phân quyền chặt chẽ giữa Quản trị HR và Nhân viên. Nếu bạn là ứng viên tìm việc, vui lòng quay lại Cổng Việc Làm IT.
          </p>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors shadow-xs"
            >
              Đăng Nhập Nội Bộ
            </Link>
            <Link
              href="/"
              className="px-4 py-2.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors shadow-xs"
            >
              Về Cổng Việc Làm IT
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!allowedRoles.includes(user.role)) {
    const isHrRole = user.role === 'HR' || user.role === 'MANAGER';
    return (
      <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans">
        <Header />
        <main className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-4 shadow-xs">
            <Lock className="w-6 h-6" />
          </div>
          <div className="font-mono text-[11px] text-amber-600 font-bold uppercase tracking-wider mb-1">
            403 — Tách Bạch Phân Quyền Vai Trò ({user.role})
          </div>
          <h2 className="text-xl font-bold tracking-tight mb-2 text-slate-900">
            Chức Năng Này Không Dành Cho Vai Trò Của Bạn
          </h2>
          <p className="text-xs text-slate-600 max-w-md mb-6 leading-relaxed">
            {isHrRole
              ? hrRedirectMessage ||
                `Bạn đang đăng nhập với vai trò Quản trị (${user.fullName}). Không gian "${pageTitle}" chỉ dành riêng cho tài khoản Nhân viên thực hiện nhiệm vụ cá nhân.`
              : employeeRedirectMessage ||
                `Bạn đang đăng nhập với tài khoản Nhân viên (${user.fullName}). Khu vực "${pageTitle}" chỉ dành cho Ban Quản trị HR giám sát và phê duyệt.`}
          </p>
          <div className="flex items-center gap-3">
            {isHrRole ? (
              <Link
                href="/dashboard"
                className="px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors shadow-xs"
              >
                Về Bảng Điều Khiển HR
              </Link>
            ) : (
              <Link
                href="/onboarding"
                className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors shadow-xs"
              >
                Về Không Gian Nhân Viên
              </Link>
            )}
            <Link
              href="/knowledge-base"
              className="px-4 py-2.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors shadow-xs"
            >
              Mở Kho Tri Thức & FAQ
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return <>{children}</>;
};
