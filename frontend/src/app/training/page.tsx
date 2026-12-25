'use client';

import React, { useMemo, useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Header } from '@/components/topdev/Header';
import Footer from '@/components/topdev/Footer';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { SemiAutoApprovalPanel } from '@/components/ai/SemiAutoApprovalPanel';
import {
  CertCameraScanner,
  ScannedCertificationRecord,
} from '@/components/training/CertCameraScanner';
import { useAuthStore } from '@/store/useAuthStore';
import { aiApi } from '@/lib/api/ai';
import {
  GraduationCap,
  BookOpen,
  Award,
  Send,
  CheckCircle2,
  AlertCircle,
  Mail,
  User,
  Calendar,
  Sparkles,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Lock,
} from 'lucide-react';

type Skill = {
  name: string;
  current: number;
  target: number;
};

type Certification = {
  id: number;
  name: string;
  issuer: string;
  issueDate: string;
  expirationDate: string;
};

const initialSkills: Skill[] = [
  { name: 'Kỹ thuật cốt lõi', current: 65, target: 85 },
  { name: 'Giao tiếp nhóm', current: 70, target: 80 },
  { name: 'Tư duy hệ thống', current: 55, target: 80 },
  { name: 'Giải quyết vấn đề', current: 60, target: 85 },
  { name: 'Phối hợp Agile', current: 80, target: 85 },
  { name: 'AI & Tự động hóa', current: 55, target: 85 },
];

const initialCertifications: Certification[] = [
  {
    id: 1,
    name: 'AWS Cloud Practitioner',
    issuer: 'Amazon Web Services',
    issueDate: '2025-03-10',
    expirationDate: '2028-03-10',
  },
  {
    id: 2,
    name: 'Professional Scrum Master I',
    issuer: 'Scrum.org',
    issueDate: '2025-07-15',
    expirationDate: '',
  },
  {
    id: 3,
    name: 'Certified Kubernetes Administrator (CKA)',
    issuer: 'Cloud Native Computing Foundation',
    issueDate: '2025-01-10',
    expirationDate: '2027-01-10',
  },
];

function RadarChart({ skills }: { skills: Skill[] }) {
  const center = 180;
  const radius = 125;

  const points = (values: number[]) =>
    values
      .map((value, index) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * index) / values.length;
        const r = (value / 100) * radius;
        return `${center + r * Math.cos(angle)},${center + r * Math.sin(angle)}`;
      })
      .join(' ');

  const grid = [20, 40, 60, 80, 100];

  return (
    <svg
      viewBox="0 0 360 360"
      role="img"
      aria-label="Biểu đồ Radar đối chiếu kỹ năng hiện tại và mục tiêu"
      className="mx-auto w-full max-w-[380px]"
    >
      {grid.map((level) => (
        <polygon
          key={level}
          points={points(skills.map(() => level))}
          fill="none"
          stroke="#d1d5db"
          strokeWidth="1"
          transform={`translate(${center - 180} ${center - 180})`}
        />
      ))}

      {skills.map((skill, index) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * index) / skills.length;
        const x = center + radius * Math.cos(angle);
        const y = center + radius * Math.sin(angle);
        const labelX = center + (radius + 28) * Math.cos(angle);
        const labelY = center + (radius + 28) * Math.sin(angle);

        return (
          <g key={skill.name}>
            <line x1={center} y1={center} x2={x} y2={y} stroke="#d1d5db" />
            <text
              x={labelX}
              y={labelY}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="10"
              fill="currentColor"
            >
              {skill.name}
            </text>
          </g>
        );
      })}

      <polygon
        points={points(skills.map((skill) => skill.target))}
        fill="#f59e0b"
        fillOpacity="0.12"
        stroke="#d97706"
        strokeWidth="2"
      />

      <polygon
        points={points(skills.map((skill) => skill.current))}
        fill="#2563eb"
        fillOpacity="0.22"
        stroke="#2563eb"
        strokeWidth="2"
      />
    </svg>
  );
}

function formatDate(date: string) {
  if (!date) return 'Không hết hạn';
  return new Date(`${date}T00:00:00`).toLocaleDateString('vi-VN');
}

function getStatus(expirationDate: string) {
  if (!expirationDate) {
    return { label: 'Không hết hạn', className: 'bg-blue-100 text-blue-800' };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const expiry = new Date(`${expirationDate}T00:00:00`);
  const daysLeft = Math.ceil(
    (expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (daysLeft < 0) {
    return { label: 'Đã hết hạn', className: 'bg-red-100 text-red-800' };
  }

  if (daysLeft <= 90) {
    return {
      label: 'Sắp hết hạn',
      className: 'bg-amber-100 text-amber-800',
    };
  }

  return { label: 'Còn hiệu lực', className: 'bg-green-100 text-green-800' };
}

export default function TrainingPage() {
  const { user, initAuth } = useAuthStore();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const isHR = Boolean(user && (user.role === 'HR' || user.role === 'MANAGER'));
  const isEmployee = Boolean(user && user.role === 'EMPLOYEE');

  const [skills, setSkills] = useState(initialSkills);
  const [certifications, setCertifications] = useState(initialCertifications);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showCertCamera, setShowCertCamera] = useState(false);

  const [name, setName] = useState('');
  const [issuer, setIssuer] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expirationDate, setExpirationDate] = useState('');

  // HR Semi-Auto Training Reminder Form
  const [reminderData, setReminderData] = useState({
    employeeName: 'Trần Anh Tân',
    employeeEmail: 'anhtanht1905@gmail.com',
    courseName: 'AWS Solutions Architect & Next.js Microservices',
    dueDate: '30/12/2026',
    progress: 85,
  });
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [approvalRefresh, setApprovalRefresh] = useState(0);

  // LangChain RAG Skill Gap Recommendations
  const [courseRecs, setCourseRecs] = useState<any[]>([]);
  const [fetchingRecs, setFetchingRecs] = useState(false);

  const fetchRecommendations = useCallback(async (createDrafts = false) => {
    setFetchingRecs(true);
    try {
      const res = await aiApi.getSkillGaps(createDrafts);
      if (Array.isArray(res?.recommendations)) {
        setCourseRecs(res.recommendations);
      }
      if (createDrafts) {
        setApprovalRefresh((n) => n + 1);
      }
    } catch (err) {
      console.warn('Lỗi lấy gợi ý khóa học:', err);
    } finally {
      setFetchingRecs(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetchRecommendations(false);
    }
  }, [user, fetchRecommendations]);

  const filteredCertifications = useMemo(
    () =>
      certifications.filter((cert) =>
        `${cert.name} ${cert.issuer}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [certifications, search],
  );

  const totalSkills = skills.length;
  const averageGap =
    skills.reduce(
      (sum, skill) => sum + Math.max(skill.target - skill.current, 0),
      0,
    ) / totalSkills;

  function addCertification(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !issuer.trim() || !issueDate) {
      alert('Vui lòng nhập tên chứng chỉ, đơn vị cấp và ngày cấp.');
      return;
    }

    if (expirationDate && expirationDate < issueDate) {
      alert('Ngày hết hạn không được trước ngày cấp.');
      return;
    }

    setCertifications((previous) => [
      ...previous,
      {
        id: Date.now(),
        name: name.trim(),
        issuer: issuer.trim(),
        issueDate,
        expirationDate,
      },
    ]);

    setName('');
    setIssuer('');
    setIssueDate('');
    setExpirationDate('');
    setShowForm(false);
  }

  const handleCertScanned = (scanned: ScannedCertificationRecord) => {
    setCertifications((prev) => {
      const numericId = Date.now();
      const existsIdx = prev.findIndex((c) => c.name === scanned.name);
      const nextItem: Certification = {
        id: existsIdx >= 0 ? prev[existsIdx].id : numericId,
        name: scanned.name,
        issuer: scanned.issuer || 'Chưa rõ đơn vị cấp',
        issueDate: scanned.issueDate ? String(scanned.issueDate).slice(0, 10) : '',
        expirationDate: scanned.expirationDate
          ? String(scanned.expirationDate).slice(0, 10)
          : '',
      };
      if (existsIdx >= 0) {
        return prev.map((c, idx) => (idx === existsIdx ? nextItem : c));
      }
      return [nextItem, ...prev];
    });
    setApprovalRefresh((n) => n + 1);
  };

  function deleteCertification(id: number) {
    if (!window.confirm('Bạn có chắc muốn xóa chứng chỉ này?')) return;
    setCertifications((previous) =>
      previous.filter((cert) => cert.id !== id),
    );
  }

  function updateSkill(
    index: number,
    field: 'current' | 'target',
    value: number,
  ) {
    if (field === 'target' && !isHR) return;
    setSkills((previous) =>
      previous.map((skill, i) =>
        i === index ? { ...skill, [field]: value } : skill,
      ),
    );
  }

  const handleDraftTrainingProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setStatus(null);

    try {
      const res = await aiApi.draftTrainingReminderProposal({
        ...reminderData,
        employeeEmail: reminderData.employeeEmail.trim().replace(/^=/, ''),
        employeeName: reminderData.employeeName.trim(),
      });

      setStatus({
        type: 'success',
        message:
          res.message ||
          'Trợ Lý UpCareer đã soạn bản nháp nhắc nhở theo chính sách đào tạo và đưa vào Cổng Duyệt Đề Xuất!',
      });
      setApprovalRefresh((n) => n + 1);
    } catch {
      setStatus({
        type: 'error',
        message: 'Không thể tạo bản nháp nhắc nhở đào tạo. Vui lòng thử lại.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <RoleGuard
      allowedRoles={['HR', 'MANAGER', 'EMPLOYEE']}
      pageTitle="Đào Tạo & Phát Triển Kỹ Năng"
    >
      <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans">
        <Header />

        <main className="flex-1 p-4 sm:p-6 md:p-8 max-w-7xl w-full mx-auto space-y-5 sm:space-y-6">
          {/* Hero Banner Header */}
          <div className="relative overflow-hidden bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 md:p-8 text-white border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
            <div className="relative z-10 space-y-2">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] text-indigo-300 uppercase tracking-wider bg-indigo-950/80 px-2.5 py-1 rounded-md border border-indigo-800/60">
                <GraduationCap className="w-3.5 h-3.5 text-indigo-400" />
                <span>
                  {isHR
                    ? 'CỔNG QUẢN TRỊ HR · ĐÀO TẠO & SKILL MATRIX'
                    : 'KHÔNG GIAN NHÂN VIÊN · LỘ TRÌNH HỌC TẬP CÁ NHÂN'}
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-emerald-400">TRỢ LÝ ĐÀO TẠO UPCAREER</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
                <span>
                  {isHR
                    ? '🎯 Quản Trị Khoảng Cách Kỹ Năng & Duyệt Đào Tạo Bán Tự Động'
                    : '🎓 Lộ Trình Đào Tạo & Hồ Sơ Chứng Chỉ Của Tôi'}
                </span>
              </h1>
              <p className="text-xs md:text-sm text-slate-300 max-w-2xl leading-relaxed">
                {isHR
                  ? 'Đối chiếu Khung năng lực kỹ sư IT, tự động đề xuất lộ trình học cá nhân hóa và chờ HR phê duyệt trước khi gửi thông báo.'
                  : 'Theo dõi khoảng cách kỹ năng của riêng bạn, nhận gợi ý khóa học từ Kho tri thức nội bộ và cập nhật thời hạn hiệu lực chứng chỉ chuyên môn (được công ty tài trợ 100% phí thi).'}
              </p>
            </div>

            <div className="relative z-10 flex items-center gap-3 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => fetchRecommendations(isHR)}
                disabled={fetchingRecs}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 transition-all shadow-md disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${fetchingRecs ? 'animate-spin' : ''}`}
                />
                <span>
                  {fetchingRecs
                    ? 'Đang phân tích...'
                    : isHR
                      ? 'Phân tích Skill Gap & Soạn Đề xuất AI'
                      : 'Làm mới gợi ý khóa học của tôi'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowCertCamera((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-emerald-950 bg-emerald-300 hover:bg-emerald-200 transition-all shadow-md cursor-pointer"
              >
                <span>{showCertCamera ? 'Ẩn Camera Chứng chỉ' : '📷 Quét Chứng chỉ bằng Camera'}</span>
              </button>

              {isEmployee && (
                <button
                  type="button"
                  onClick={() => setShowForm(!showForm)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-slate-900 bg-white hover:bg-slate-100 transition-all shadow-md cursor-pointer"
                >
                  <span>+ Thêm chứng chỉ của tôi</span>
                </button>
              )}
            </div>
          </div>

          {/* Camera #4: Certificate Vision Scanner (Local Vision qwen2.5vl:3b / OCR) */}
          {showCertCamera && (
            <CertCameraScanner onCertificationScanned={handleCertScanned} />
          )}

          {/* HR ONLY: Semi-Automatic Approval Gate */}
          {isHR && (
            <SemiAutoApprovalPanel
              moduleFilter="TRAINING"
              title="Cổng Duyệt Lộ Trình Đào Tạo & Nhắc Hạn Chứng Chỉ"
              subtitle="Mọi lời nhắc gia hạn chứng chỉ hoặc đề xuất khóa học từ Trợ Lý UpCareer đều chờ HR rà soát và phê duyệt trước khi gửi email tới nhân sự."
              refreshTrigger={approvalRefresh}
            />
          )}

          {/* AI Course Recommendations (Filtered automatically by Role!) */}
          <div className="bg-white rounded-2xl border border-indigo-100 p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {isHR
                      ? 'Tổng Hợp Khoảng Trống Kỹ Năng Toàn Công Ty'
                      : 'Khóa Học Đề Xuất Cá Nhân Hóa Dành Riêng Cho Bạn'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Đối chiếu trực tiếp từ dữ liệu năng lực nhân sự và quy chế{' '}
                    <Link href="/knowledge-base" className="text-indigo-600 font-semibold hover:underline">
                      Khung Năng Lực IT
                    </Link>
                    .
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs px-2.5 py-1 bg-indigo-50 text-indigo-700 font-semibold rounded-md border border-indigo-200 w-fit">
                {courseRecs.length} lộ trình phù hợp
              </span>
            </div>

            {courseRecs.length === 0 ? (
              <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-600">
                {isEmployee
                  ? 'Hồ sơ kỹ năng hiện tại của bạn đang đáp ứng tốt tiêu chuẩn vị trí! Bạn có thể tra cứu thêm chính sách tài trợ chứng chỉ quốc tế tại Kho Tri Thức.'
                  : 'Chưa có khoảng trống kỹ năng nào vượt ngưỡng cần đào tạo.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {courseRecs.map((rec: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/60 hover:bg-white hover:shadow-xs transition-all flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="font-mono text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-700">
                          Chênh lệch: {rec.skill_gap} cấp ({rec.priority})
                        </span>
                        <span className="text-xs text-slate-600 font-semibold">
                          {rec.employee_name}
                        </span>
                      </div>
                      <h3 className="font-bold text-sm text-slate-900">
                        {rec.recommended_course}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1">
                        Kỹ năng mục tiêu:{' '}
                        <span className="font-semibold text-slate-800">
                          {rec.skill_name}
                        </span>{' '}
                        (Cấp {rec.current_level} → {rec.required_level})
                      </p>
                      {rec.study_allowance && (
                        <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-100 rounded px-2 py-1 mt-2">
                          ✓ Quyền lợi đào tạo: {rec.study_allowance}
                        </p>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/60 flex items-center justify-between">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {rec.providers?.map((p: string, pIdx: number) => (
                          <span
                            key={pIdx}
                            className="text-[10px] px-1.5 py-0.5 bg-white border border-slate-200 rounded text-slate-600 font-medium"
                          >
                            {p}
                          </span>
                        ))}
                      </div>
                      {rec.course_url && (
                        <a
                          href={rec.course_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800"
                        >
                          <span>Mở khóa học</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Summary Cards */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase text-slate-500">
                Nhóm năng lực theo dõi
              </p>
              <p className="mt-2 text-3xl font-extrabold text-slate-900">{totalSkills}</p>
            </div>

            <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase text-slate-500">
                Khoảng trống kỹ năng TB (Skill Gap)
              </p>
              <p className="mt-2 text-3xl font-extrabold text-amber-600">
                {averageGap.toFixed(1)}%
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase text-slate-500">
                {isHR ? 'Chứng chỉ chuyên môn mẫu' : 'Chứng chỉ cá nhân của tôi'}
              </p>
              <p className="mt-2 text-3xl font-extrabold text-slate-900">
                {certifications.length}
              </p>
            </div>
          </section>

          {/* EMPLOYEE ONLY: Add Personal Certification Form */}
          {isEmployee && showForm && (
            <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-xs">
              <h2 className="mb-4 text-base font-bold text-slate-900">
                Thêm chứng chỉ chuyên môn của tôi
              </h2>

              <form
                onSubmit={addCertification}
                className="grid gap-4 sm:grid-cols-2"
              >
                <label className="text-xs font-bold text-slate-700">
                  Tên chứng chỉ *
                  <input
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm font-normal"
                    placeholder="Ví dụ: AWS Solutions Architect Associate"
                  />
                </label>

                <label className="text-xs font-bold text-slate-700">
                  Đơn vị cấp *
                  <input
                    required
                    value={issuer}
                    onChange={(event) => setIssuer(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm font-normal"
                    placeholder="Ví dụ: Amazon Web Services"
                  />
                </label>

                <label className="text-xs font-bold text-slate-700">
                  Ngày cấp *
                  <input
                    required
                    type="date"
                    value={issueDate}
                    onChange={(event) => setIssueDate(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm font-normal"
                  />
                </label>

                <label className="text-xs font-bold text-slate-700">
                  Ngày hết hạn
                  <input
                    type="date"
                    value={expirationDate}
                    min={issueDate || undefined}
                    onChange={(event) => setExpirationDate(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm font-normal"
                  />
                </label>

                <div className="flex gap-3 sm:col-span-2">
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 transition cursor-pointer"
                  >
                    Lưu chứng chỉ cá nhân
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="rounded-lg border border-slate-200 px-5 py-2.5 text-xs font-semibold hover:bg-slate-100 transition cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Skill Gap Radar Chart & Certifications Table */}
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs min-w-0 overflow-hidden">
              <div className="mb-3">
                <h2 className="text-base font-bold text-slate-900">
                  Biểu Đồ Đối Chiếu Khung Năng Lực (Skill Gap Radar)
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {isHR
                    ? 'HR có quyền điều chỉnh mức chuẩn Mục tiêu cho các vị trí chuyên môn.'
                    : 'Tự đánh giá mức Hiện tại của bạn so với chuẩn Mục tiêu công ty.'}
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-5 text-xs font-semibold">
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-blue-600" />
                  Hiện tại
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-amber-600" />
                  Mục tiêu công ty
                </span>
              </div>

              <RadarChart skills={skills} />

              <div className="mt-4 space-y-3.5 border-t border-slate-100 pt-4">
                {skills.map((skill, index) => (
                  <div key={skill.name} className="grid gap-2 sm:grid-cols-3">
                    <p className="self-center text-xs font-bold text-slate-800">
                      {skill.name}
                    </p>

                    <label className="text-xs text-slate-600">
                      Hiện tại: <strong>{skill.current}</strong>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={skill.current}
                        onChange={(event) =>
                          updateSkill(index, 'current', Number(event.target.value))
                        }
                        className="mt-1 block w-full"
                      />
                    </label>

                    <label className="text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        Mục tiêu: <strong>{skill.target}</strong>
                        {!isHR && <Lock className="w-3 h-3 text-slate-400" />}
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        disabled={!isHR}
                        value={skill.target}
                        onChange={(event) =>
                          updateSkill(index, 'target', Number(event.target.value))
                        }
                        className="mt-1 block w-full disabled:opacity-50"
                      />
                    </label>
                  </div>
                ))}
              </div>
            </div>

            {/* Certifications Table */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs min-w-0 overflow-hidden flex flex-col justify-between">
              <div>
                <div className="mb-4">
                  <h2 className="text-base font-bold text-slate-900">
                    {isHR
                      ? 'Theo Dõi Thời Hạn Chứng Chỉ Chuyên Môn'
                      : 'Danh Sách Chứng Chỉ Của Tôi & Hiệu Lực'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Chính sách đào tạo: Công ty tài trợ 100% chi phí thi & gia hạn chứng chỉ chiến lược.
                  </p>
                </div>

                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Tìm tên chứng chỉ hoặc đơn vị cấp..."
                  className="mb-4 w-full rounded-xl border border-slate-200 p-2.5 text-xs"
                />

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px] text-left text-xs">
                    <thead className="bg-slate-100 text-slate-600 font-bold">
                      <tr>
                        <th className="p-3">Chứng chỉ</th>
                        <th className="p-3">Ngày cấp</th>
                        <th className="p-3">Hết hạn</th>
                        <th className="p-3">Trạng thái</th>
                        {isEmployee && <th className="p-3">Thao tác</th>}
                      </tr>
                    </thead>

                    <tbody>
                      {filteredCertifications.map((cert) => {
                        const certStatus = getStatus(cert.expirationDate);
                        return (
                          <tr
                            key={cert.id}
                            className="border-b border-slate-100 last:border-0 hover:bg-slate-50/50"
                          >
                            <td className="p-3">
                              <p className="font-bold text-slate-900">{cert.name}</p>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {cert.issuer}
                              </p>
                            </td>
                            <td className="p-3 whitespace-nowrap">
                              {formatDate(cert.issueDate)}
                            </td>
                            <td className="p-3 whitespace-nowrap">
                              {formatDate(cert.expirationDate)}
                            </td>
                            <td className="p-3">
                              <span
                                className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${certStatus.className}`}
                              >
                                {certStatus.label}
                              </span>
                            </td>
                            <button
                type="button"
                onClick={() => setShowCertCamera((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-emerald-950 bg-emerald-300 hover:bg-emerald-200 transition-all shadow-md cursor-pointer"
              >
                <span>{showCertCamera ? 'Ẩn Camera Chứng chỉ' : '📷 Quét Chứng chỉ bằng Camera'}</span>
              </button>

              {isEmployee && (
                              <td className="p-3">
                                <button
                                  type="button"
                                  onClick={() => deleteCertification(cert.id)}
                                  className="font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
                                >
                                  Xóa
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="mt-4 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
                <Award className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Quyền lợi nội bộ: Tài trợ 100% lệ phí AWS, CKA, PSM, Google Cloud & ISTQB.{' '}
                  <Link href="/knowledge-base" className="font-bold underline">
                    Xem chi tiết quy chế
                  </Link>
                </span>
              </div>
            </div>
          </section>

          {/* HR ONLY: Draft Semi-Automatic Training Reminder Form */}
          {isHR && (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
              <div className="flex items-center gap-3 mb-4 pb-4 border-b border-slate-100">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Soạn Bản Nháp Nhắc Nhở Đào Tạo & Chứng Chỉ
                  </h2>
                  <p className="text-xs text-slate-500">
                    Chỉ dành cho Quản trị HR: Trợ Lý UpCareer đối chiếu chính sách đào tạo để soạn nháp email vào Cổng Duyệt phía trên trước khi gửi tới nhân sự.
                  </p>
                </div>
              </div>

              {status && (
                <div
                  className={`p-4 rounded-xl mb-4 flex items-center gap-3 ${
                    status.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {status.type === 'success' ? (
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-5 h-5 shrink-0" />
                  )}
                  <span className="text-xs md:text-sm font-semibold">
                    {status.message}
                  </span>
                </div>
              )}

              <form onSubmit={handleDraftTrainingProposal} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Tên nhân viên nhận thông báo
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        required
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        value={reminderData.employeeName}
                        onChange={(e) =>
                          setReminderData({
                            ...reminderData,
                            employeeName: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Email nhân viên
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="email"
                        required
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        value={reminderData.employeeEmail}
                        onChange={(e) =>
                          setReminderData({
                            ...reminderData,
                            employeeEmail: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Khóa học / Chứng chỉ mục tiêu
                    </label>
                    <div className="relative">
                      <BookOpen className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        required
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        value={reminderData.courseName}
                        onChange={(e) =>
                          setReminderData({
                            ...reminderData,
                            courseName: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Hạn hoàn thành (Deadline)
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        required
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        value={reminderData.dueDate}
                        onChange={(e) =>
                          setReminderData({
                            ...reminderData,
                            dueDate: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl transition shadow-xs flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {loading
                      ? 'Trợ Lý UpCareer đang soạn bản nháp...'
                      : 'AI Soạn Bản Nháp Đưa Vào Cổng Chờ HR Duyệt'}
                  </span>
                </button>
              </form>
            </section>
          )}
        </main>
        <Footer />
      </div>
    </RoleGuard>
  );
}
