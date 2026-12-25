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
import { api } from '@/lib/api';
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
  Plus,
  Trash2,
  TrendingUp,
  DollarSign,
  Camera,
  Users,
  Pencil,
  X,
} from 'lucide-react';

interface EmployeeOption {
  userId: string;
  name: string;
  email: string;
  dept: string;
}

interface DbSkill {
  id: string;
  userId: string;
  employeeName: string;
  employeeEmail: string;
  department: string;
  skillName: string;
  currentLevel: number;
  requiredLevel: number;
  currentPercent: number;
  targetPercent: number;
  gap: number;
  priority: 'HIGH' | 'MEDIUM' | 'OK';
}

interface DbCertification {
  id: string;
  userId: string;
  employeeName: string;
  employeeEmail: string;
  name: string;
  issuer: string | null;
  issueDate: string;
  expirationDate: string | null;
  credentialId: string | null;
  verificationMode: string;
  approvalStatus: string;
  daysLeft: number | null;
  expiryStatus: 'NO_EXPIRY' | 'EXPIRED' | 'URGENT' | 'EXPIRING_SOON' | 'VALID';
}

interface DbTrainingRoi {
  id: string;
  trainingName: string;
  description: string | null;
  cost: number;
  benefit: number;
  trainingDate: string | null;
  employeeName: string;
  netValue: number;
  roiPercent: number;
}

interface TrainingRoiSummary {
  totalPrograms: number;
  totalCost: number;
  totalBenefit: number;
  netValue: number;
  roiPercent: number;
}

interface AiRoadmapResponse {
  model: string;
  usedLocalLlm: boolean;
  roadmap: {
    overallSummary: string;
    roiInsight: string;
    recommendedRoadmap: Array<{
      skillName: string;
      priority: 'HIGH' | 'MEDIUM';
      recommendedCourse: string;
      estimatedHours: number;
      rationale: string;
      studyAllowance: string;
    }>;
  };
  proposalsCreated: number;
  message: string;
}

function RadarChart({ skills }: { skills: DbSkill[] }) {
  // Gom theo tên kỹ năng khi HR xem toàn công ty để tránh trùng trục Radar
  const aggregated = useMemo(() => {
    const map = new Map<
      string,
      { id: string; skillName: string; currentSum: number; targetSum: number; count: number }
    >();
    for (const s of skills) {
      const key = s.skillName.trim().toLowerCase();
      const prev = map.get(key);
      if (prev) {
        prev.currentSum += s.currentPercent;
        prev.targetSum += s.targetPercent;
        prev.count += 1;
      } else {
        map.set(key, {
          id: s.id,
          skillName: s.skillName,
          currentSum: s.currentPercent,
          targetSum: s.targetPercent,
          count: 1,
        });
      }
    }
    return Array.from(map.values())
      .slice(0, 8)
      .map((item) => ({
        id: item.id,
        skillName: item.skillName,
        currentPercent: Math.round(item.currentSum / item.count),
        targetPercent: Math.round(item.targetSum / item.count),
      }));
  }, [skills]);

  const displaySkills = aggregated;
  if (displaySkills.length < 3) {
    return (
      <div className="py-10 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200 my-4">
        Cần tối thiểu 3 kỹ năng khác nhau để vẽ biểu đồ Radar năng lực.
      </div>
    );
  }

  const center = 180;
  const radius = 120;

  const points = (values: number[]) =>
    values
      .map((value, index) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * index) / values.length;
        const r = (Math.min(100, Math.max(0, value)) / 100) * radius;
        return `${center + r * Math.cos(angle)},${center + r * Math.sin(angle)}`;
      })
      .join(' ');

  const grid = [20, 40, 60, 80, 100];

  return (
    <svg
      viewBox="0 0 360 360"
      role="img"
      aria-label="Biểu đồ Radar đối chiếu kỹ năng hiện tại và mục tiêu"
      className="mx-auto w-full max-w-[360px]"
    >
      {grid.map((level) => (
        <polygon
          key={level}
          points={points(displaySkills.map(() => level))}
          fill="none"
          stroke="#d1d5db"
          strokeWidth="1"
        />
      ))}

      {displaySkills.map((skill, index) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * index) / displaySkills.length;
        const x = center + radius * Math.cos(angle);
        const y = center + radius * Math.sin(angle);
        const labelX = center + (radius + 26) * Math.cos(angle);
        const labelY = center + (radius + 26) * Math.sin(angle);
        const shortName =
          skill.skillName.length > 18
            ? `${skill.skillName.slice(0, 17)}…`
            : skill.skillName;

        return (
          <g key={skill.id}>
            <line x1={center} y1={center} x2={x} y2={y} stroke="#d1d5db" />
            <text
              x={labelX}
              y={labelY}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="9.5"
              fill="#334155"
            >
              {shortName}
            </text>
          </g>
        );
      })}

      <polygon
        points={points(displaySkills.map((s) => s.targetPercent))}
        fill="#f59e0b"
        fillOpacity="0.14"
        stroke="#d97706"
        strokeWidth="2"
      />

      <polygon
        points={points(displaySkills.map((s) => s.currentPercent))}
        fill="#2563eb"
        fillOpacity="0.24"
        stroke="#2563eb"
        strokeWidth="2"
      />
    </svg>
  );
}

function formatDate(date: string | null) {
  if (!date) return 'Không hết hạn';
  return new Date(date).toLocaleDateString('vi-VN');
}

function formatCurrencyVnd(amount: number) {
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`;
}

function getExpiryBadge(cert: DbCertification) {
  switch (cert.expiryStatus) {
    case 'EXPIRED':
      return { label: 'Đã hết hạn', className: 'bg-rose-100 text-rose-800' };
    case 'URGENT':
      return {
        label: `Khẩn cấp (${cert.daysLeft} ngày)`,
        className: 'bg-rose-100 text-rose-800',
      };
    case 'EXPIRING_SOON':
      return {
        label: `Sắp hết hạn (${cert.daysLeft} ngày)`,
        className: 'bg-amber-100 text-amber-800',
      };
    case 'VALID':
      return { label: 'Còn hiệu lực', className: 'bg-emerald-100 text-emerald-800' };
    default:
      return { label: 'Không hết hạn', className: 'bg-blue-100 text-blue-800' };
  }
}

export default function TrainingPage() {
  const { user, initAuth } = useAuthStore();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const isHR = Boolean(user && (user.role === 'HR' || user.role === 'MANAGER'));

  // Real data states
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [skills, setSkills] = useState<DbSkill[]>([]);
  const [avgGapLevels, setAvgGapLevels] = useState(0);
  const [certifications, setCertifications] = useState<DbCertification[]>([]);
  const [roiItems, setRoiItems] = useState<DbTrainingRoi[]>([]);
  const [roiSummary, setRoiSummary] = useState<TrainingRoiSummary>({
    totalPrograms: 0,
    totalCost: 0,
    totalBenefit: 0,
    netValue: 0,
    roiPercent: 0,
  });

  const [loadingData, setLoadingData] = useState(false);
  const [search, setSearch] = useState('');
  const [showCertForm, setShowCertForm] = useState(false);
  const [showCertCamera, setShowCertCamera] = useState(false);
  const [showSkillForm, setShowSkillForm] = useState(false);
  const [showRoiForm, setShowRoiForm] = useState(false);

  // Add Certification form
  const [certForm, setCertForm] = useState({
    userId: '',
    name: '',
    issuer: '',
    issueDate: '',
    expirationDate: '',
    credentialId: '',
  });

  // Add Skill form
  const [skillForm, setSkillForm] = useState({
    userId: '',
    skillName: '',
    currentLevel: 2,
    requiredLevel: 4,
  });

  // Add / Edit Training ROI form (HR)
  const [roiForm, setRoiForm] = useState({
    userId: '',
    trainingName: '',
    description: '',
    cost: 10_000_000,
    benefit: 35_000_000,
    trainingDate: new Date().toISOString().split('T')[0],
  });
  const [editingRoiId, setEditingRoiId] = useState<string | null>(null);
  const [editRoiForm, setEditRoiForm] = useState({
    trainingName: '',
    description: '',
    cost: 0,
    benefit: 0,
  });

  // HR Semi-Auto Training Reminder Form
  const [reminderData, setReminderData] = useState({
    employeeName: '',
    employeeEmail: '',
    courseName: 'AWS Solutions Architect & Cloud DevOps',
    dueDate: '30/12/2026',
    progress: 85,
  });
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [approvalRefresh, setApprovalRefresh] = useState(0);

  // AI Skill Gap & Roadmap state
  const [courseRecs, setCourseRecs] = useState<any[]>([]);
  const [aiRoadmap, setAiRoadmap] = useState<AiRoadmapResponse | null>(null);
  const [fetchingAi, setFetchingAi] = useState(false);
  const [remindingCertId, setRemindingCertId] = useState<string | null>(null);

  const loadEmployeesForHr = useCallback(async () => {
    if (!isHR) return;
    try {
      const res = await api.get<EmployeeOption[]>('/performance/hr-employees');
      const list = Array.isArray(res.data) ? res.data : [];
      setEmployees(list);
      if (list.length > 0) {
        const defaultEmp = list[0];
        const defaultUid = defaultEmp.userId;
        setSkillForm((p) => (p.userId ? p : { ...p, userId: defaultUid }));
        setCertForm((p) => (p.userId ? p : { ...p, userId: defaultUid }));
        setRoiForm((p) => (p.userId ? p : { ...p, userId: defaultUid }));
        setReminderData((p) =>
          !p.employeeEmail || (user?.email && p.employeeEmail === user.email)
            ? { ...p, employeeName: defaultEmp.name, employeeEmail: defaultEmp.email }
            : p,
        );
      }
    } catch {
      // Ignore if unavailable
    }
  }, [isHR, user?.email]);

  const loadTrainingData = useCallback(async () => {
    setLoadingData(true);
    const userParams = isHR && selectedUserId ? { userId: selectedUserId } : undefined;
    try {
      const [skillsRes, certsRes, roiRes, gapsRes] = await Promise.all([
        api.get('/training/skills', { params: userParams }),
        api.get<DbCertification[]>('/training/certifications', { params: userParams }),
        isHR
          ? api.get('/training/roi', { params: userParams })
          : Promise.resolve({ data: { items: [], summary: null } }),
        aiApi.getSkillGaps(false).catch(() => ({ recommendations: [] })),
      ]);

      setSkills(Array.isArray(skillsRes.data?.items) ? skillsRes.data.items : []);
      setAvgGapLevels(Number(skillsRes.data?.avgGapLevels || 0));
      setCertifications(Array.isArray(certsRes.data) ? certsRes.data : []);
      setRoiItems(Array.isArray(roiRes.data?.items) ? roiRes.data.items : []);
      if (roiRes.data?.summary) {
        setRoiSummary(roiRes.data.summary);
      }
      if (Array.isArray(gapsRes?.recommendations)) {
        const recs =
          isHR && selectedUserId
            ? gapsRes.recommendations.filter((r: any) => r.user_id === selectedUserId)
            : gapsRes.recommendations;
        setCourseRecs(recs);
      }
    } catch (err: any) {
      setStatus({
        type: 'error',
        message:
          err?.response?.data?.message ||
          'Không thể tải dữ liệu đào tạo từ hệ thống.',
      });
    } finally {
      setLoadingData(false);
    }
  }, [isHR, selectedUserId]);

  useEffect(() => {
    if (user) {
      loadEmployeesForHr();
      setReminderData((prev) => ({
        ...prev,
        employeeName: prev.employeeName || user.fullName || 'Nhân sự',
        employeeEmail: prev.employeeEmail || user.email || '',
      }));
    }
  }, [user, loadEmployeesForHr]);

  useEffect(() => {
    if (user) {
      loadTrainingData();
    }
  }, [user, loadTrainingData]);

  const handleCertScanned = async (scanned: ScannedCertificationRecord) => {
    await loadTrainingData();
    setApprovalRefresh((n) => n + 1);
    setStatus({
      type: 'success',
      message: `Đã quét chứng chỉ "${scanned.name}" bằng Camera và gửi vào hàng đợi HR duyệt.`,
    });
  };

  const handleAnalyzeAiRoadmap = async (createProposals = false) => {
    setFetchingAi(true);
    setStatus(null);
    try {
      const res = await api.post<AiRoadmapResponse>('/training/ai-roadmap', {
        ...(isHR && selectedUserId ? { userId: selectedUserId } : {}),
        createProposals: isHR && createProposals,
      });
      setAiRoadmap(res.data);
      if (createProposals) {
        setApprovalRefresh((n) => n + 1);
      }
      setStatus({
        type: 'success',
        message: res.data.message,
      });
      const gapsRes = await aiApi.getSkillGaps(false).catch(() => null);
      if (Array.isArray(gapsRes?.recommendations)) {
        setCourseRecs(gapsRes.recommendations);
      }
    } catch (err: any) {
      setStatus({
        type: 'error',
        message:
          err?.response?.data?.message ||
          'Không thể phân tích Skill Gap & Training ROI.',
      });
    } finally {
      setFetchingAi(false);
    }
  };

  // Skills CRUD handlers
  const handleSeedSkills = async () => {
    setLoadingData(true);
    try {
      await api.post(
        '/training/skills/seed',
        isHR && selectedUserId ? { userId: selectedUserId } : {},
      );
      await loadTrainingData();
      setStatus({ type: 'success', message: 'Đã khởi tạo 6 kỹ năng chuẩn vào hệ thống!' });
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.response?.data?.message || 'Lỗi khởi tạo kỹ năng.' });
    } finally {
      setLoadingData(false);
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillForm.skillName.trim()) return;
    setSubmitting(true);
    try {
      await api.post('/training/skills', {
        ...(isHR ? { userId: skillForm.userId || selectedUserId || undefined } : {}),
        skillName: skillForm.skillName.trim(),
        currentLevel: skillForm.currentLevel,
        requiredLevel: skillForm.requiredLevel,
      });
      setSkillForm((p) => ({ ...p, skillName: '', currentLevel: 2, requiredLevel: 4 }));
      setShowSkillForm(false);
      await loadTrainingData();
      setStatus({ type: 'success', message: 'Đã lưu kỹ năng mới vào hệ thống!' });
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.response?.data?.message || 'Không thể thêm kỹ năng.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateSkillLevel = async (
    skillId: string,
    field: 'currentLevel' | 'requiredLevel',
    value: number,
  ) => {
    if (field === 'requiredLevel' && !isHR) return;
    setSkills((prev) =>
      prev.map((s) => {
        if (s.id !== skillId) return s;
        const nextCurrent = field === 'currentLevel' ? value : s.currentLevel;
        const nextRequired = field === 'requiredLevel' ? value : s.requiredLevel;
        const gap = Math.max(0, nextRequired - nextCurrent);
        return {
          ...s,
          currentLevel: nextCurrent,
          requiredLevel: nextRequired,
          currentPercent: nextCurrent * 20,
          targetPercent: nextRequired * 20,
          gap,
          priority: gap >= 2 ? 'HIGH' : gap === 1 ? 'MEDIUM' : 'OK',
        };
      }),
    );
    try {
      await api.patch(`/training/skills/${skillId}`, { [field]: value });
    } catch {
      await loadTrainingData();
    }
  };

  const handleDeleteSkill = async (skillId: string) => {
    if (!window.confirm('Xóa kỹ năng này khỏi cơ sở dữ liệu?')) return;
    try {
      await api.delete(`/training/skills/${skillId}`);
      await loadTrainingData();
    } catch {}
  };

  // Certifications CRUD handlers
  const handleSeedCerts = async () => {
    setLoadingData(true);
    try {
      await api.post(
        '/training/certifications/seed',
        isHR && selectedUserId ? { userId: selectedUserId } : {},
      );
      await loadTrainingData();
      setStatus({ type: 'success', message: 'Đã khởi tạo chứng chỉ mẫu vào hệ thống!' });
    } catch {} finally {
      setLoadingData(false);
    }
  };

  const handleAddCertification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certForm.name.trim() || !certForm.issueDate) return;
    setSubmitting(true);
    setStatus(null);
    try {
      await api.post('/training/certifications', {
        ...(isHR ? { userId: certForm.userId || selectedUserId || undefined } : {}),
        name: certForm.name.trim(),
        issuer: certForm.issuer.trim() || undefined,
        issueDate: certForm.issueDate,
        expirationDate: certForm.expirationDate || null,
        credentialId: certForm.credentialId.trim() || undefined,
      });
      setCertForm((p) => ({
        ...p,
        name: '',
        issuer: '',
        issueDate: '',
        expirationDate: '',
        credentialId: '',
      }));
      setShowCertForm(false);
      await loadTrainingData();
      setStatus({ type: 'success', message: 'Đã lưu chứng chỉ vào hệ thống!' });
    } catch (err: any) {
      setStatus({
        type: 'error',
        message: err?.response?.data?.message || 'Không thể lưu chứng chỉ.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCertification = async (id: string) => {
    if (!window.confirm('Bạn có chắc muốn xóa chứng chỉ này?')) return;
    try {
      await api.delete(`/training/certifications/${id}`);
      await loadTrainingData();
      setStatus({ type: 'success', message: 'Đã xóa chứng chỉ khỏi cơ sở dữ liệu.' });
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.response?.data?.message || 'Lỗi khi xóa chứng chỉ.' });
    }
  };

  const handleVerifyCertification = async (
    certId: string,
    approvalStatus: 'APPROVED' | 'REJECTED',
  ) => {
    setStatus(null);
    try {
      await api.patch(`/training/certifications/${certId}`, { approvalStatus });
      await loadTrainingData();
      setApprovalRefresh((n) => n + 1);
      setStatus({
        type: 'success',
        message:
          approvalStatus === 'APPROVED'
            ? 'Đã xác minh và phê duyệt chứng chỉ chuyên môn!'
            : 'Đã từ chối chứng chỉ (không gửi email duyệt).',
      });
    } catch (err: any) {
      setStatus({
        type: 'error',
        message:
          err?.response?.data?.message || 'Không thể cập nhật trạng thái xác minh chứng chỉ.',
      });
    }
  };

  const handleDraftCertReminder = async (certId: string) => {
    setRemindingCertId(certId);
    setStatus(null);
    try {
      const res = await api.post(`/training/certifications/${certId}/ai-reminder`);
      setApprovalRefresh((n) => n + 1);
      setStatus({
        type: 'success',
        message:
          res.data?.message ||
          'Đã soạn bản nháp nhắc gia hạn chứng chỉ đưa vào Cổng Duyệt Bán Tự Động!',
      });
    } catch (err: any) {
      setStatus({
        type: 'error',
        message: err?.response?.data?.message || 'Không thể tạo đề xuất nhắc gia hạn.',
      });
    } finally {
      setRemindingCertId(null);
    }
  };

  // Training ROI CRUD handlers (HR)
  const handleSeedRoi = async () => {
    setLoadingData(true);
    try {
      await api.post('/training/roi/seed', {});
      await loadTrainingData();
      setStatus({ type: 'success', message: 'Đã khởi tạo dữ liệu Training ROI mẫu vào hệ thống!' });
    } catch {} finally {
      setLoadingData(false);
    }
  };

  const handleAddRoi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roiForm.trainingName.trim()) return;
    setSubmitting(true);
    setStatus(null);
    try {
      await api.post('/training/roi', {
        userId: roiForm.userId || selectedUserId || undefined,
        trainingName: roiForm.trainingName.trim(),
        description: roiForm.description.trim() || undefined,
        cost: Number(roiForm.cost),
        benefit: Number(roiForm.benefit),
        trainingDate: roiForm.trainingDate || undefined,
      });
      setRoiForm((p) => ({
        ...p,
        trainingName: '',
        description: '',
        cost: 10_000_000,
        benefit: 35_000_000,
        trainingDate: new Date().toISOString().split('T')[0],
      }));
      setShowRoiForm(false);
      await loadTrainingData();
      setStatus({ type: 'success', message: 'Đã lưu chương trình Training ROI vào hệ thống!' });
    } catch (err: any) {
      setStatus({ type: 'error', message: err?.response?.data?.message || 'Không thể lưu Training ROI.' });
    } finally {
      setSubmitting(false);
    }
  };

  const startEditRoi = (item: DbTrainingRoi) => {
    setEditingRoiId(item.id);
    setEditRoiForm({
      trainingName: item.trainingName,
      description: item.description || '',
      cost: item.cost,
      benefit: item.benefit,
    });
  };

  const handleSaveEditRoi = async (id: string) => {
    if (!editRoiForm.trainingName.trim()) return;
    setSubmitting(true);
    setStatus(null);
    try {
      await api.patch(`/training/roi/${id}`, {
        trainingName: editRoiForm.trainingName.trim(),
        description: editRoiForm.description.trim(),
        cost: Number(editRoiForm.cost),
        benefit: Number(editRoiForm.benefit),
      });
      setEditingRoiId(null);
      await loadTrainingData();
      setStatus({ type: 'success', message: 'Đã cập nhật bản ghi Training ROI.' });
    } catch (err: any) {
      setStatus({
        type: 'error',
        message: err?.response?.data?.message || 'Không thể cập nhật Training ROI.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRoi = async (id: string) => {
    if (!window.confirm('Xóa bản ghi Training ROI này?')) return;
    try {
      await api.delete(`/training/roi/${id}`);
      await loadTrainingData();
    } catch {}
  };

  const handleDraftManualReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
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
          'Trợ Lý UpCareer đã soạn bản nháp nhắc nhở và đưa vào Cổng Duyệt Bán Tự Động!',
      });
      setApprovalRefresh((n) => n + 1);
    } catch {
      setStatus({
        type: 'error',
        message: 'Không thể tạo bản nháp nhắc nhở đào tạo. Vui lòng thử lại.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredCertifications = useMemo(
    () =>
      certifications.filter((cert) =>
        `${cert.name} ${cert.issuer || ''} ${cert.employeeName}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [certifications, search],
  );

  const maxRoiBarValue = useMemo(() => {
    const maxVal = roiItems.reduce(
      (max, item) => Math.max(max, item.cost, item.benefit),
      0,
    );
    return maxVal > 0 ? maxVal : 1;
  }, [roiItems]);

  return (
    <RoleGuard
      allowedRoles={['HR', 'MANAGER', 'EMPLOYEE']}
      pageTitle="Đào Tạo & Phát Triển Kỹ Năng"
    >
      <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans overflow-x-hidden">
        <Header />

        <main className="flex-1 p-4 sm:p-6 md:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* Hero Banner */}
          <div className="relative overflow-hidden bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 md:p-8 text-white border border-slate-800 shadow-xl flex flex-col gap-5">
            <div className="relative z-10 space-y-2">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] text-indigo-300 uppercase tracking-wider bg-indigo-950/80 px-2.5 py-1 rounded-md border border-indigo-800/60 flex-wrap">
                <GraduationCap className="w-3.5 h-3.5 text-indigo-400" />
                <span>
                  {isHR
                    ? 'QUẢN TRỊ HR · SKILL GAP, CHỨNG CHỈ & TRAINING ROI'
                    : 'KHÔNG GIAN NHÂN VIÊN · LỘ TRÌNH HỌC TẬP & CHỨNG CHỈ'}
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-emerald-400">TRỢ LÝ UPCAREER</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-white">
                {isHR
                  ? '🎯 Quản Trị Skill Gap, Chứng Chỉ & Hiệu Quả Đầu Tư Training ROI'
                  : '🎓 Khung Năng Lực, Lộ Trình Khóa Học & Chứng Chỉ Của Tôi'}
              </h1>
              <p className="text-xs md:text-sm text-slate-300 max-w-2xl leading-relaxed">
                Dữ liệu kỹ năng, chứng chỉ và hiệu quả đầu tư Training ROI được đồng bộ trực tiếp trên hệ thống. Trợ Lý UpCareer đối chiếu Khung Năng lực 5 cấp để gợi ý lộ trình khóa học và chờ HR duyệt trước khi gửi thông báo.
              </p>
            </div>

            <div className="relative z-10 flex items-center gap-2.5 flex-wrap">
              {isHR && employees.length > 0 && (
                <div className="inline-flex items-center gap-1.5 bg-slate-800/90 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 max-w-full min-w-0">
                  <Users className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <select
                    value={selectedUserId}
                    onChange={(e) => {
                      const uid = e.target.value;
                      setSelectedUserId(uid);
                      if (uid) {
                        setSkillForm((p) => ({ ...p, userId: uid }));
                        setCertForm((p) => ({ ...p, userId: uid }));
                        setRoiForm((p) => ({ ...p, userId: uid }));
                        const matchedEmp = employees.find((emp) => emp.userId === uid);
                        if (matchedEmp) {
                          setReminderData((p) => ({
                            ...p,
                            employeeName: matchedEmp.name,
                            employeeEmail: matchedEmp.email,
                          }));
                        }
                      }
                    }}
                    className="bg-transparent font-semibold text-xs text-white focus:outline-none cursor-pointer max-w-[200px] sm:max-w-[260px] truncate"
                  >
                    <option value="" className="text-slate-900">
                      Tất cả nhân sự
                    </option>
                    {employees.map((emp) => (
                      <option key={emp.userId} value={emp.userId} className="text-slate-900">
                        {emp.name} ({emp.dept})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                onClick={loadTrainingData}
                disabled={loadingData}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl font-bold text-xs text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCertCamera((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-emerald-950 bg-emerald-300 hover:bg-emerald-200 transition-all shadow-md cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{showCertCamera ? 'Ẩn Camera Chứng chỉ' : 'Quét Chứng chỉ bằng Camera'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleAnalyzeAiRoadmap(isHR)}
                disabled={fetchingAi}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-white bg-indigo-600 hover:bg-indigo-700 shadow-md disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className={`w-3.5 h-3.5 ${fetchingAi ? 'animate-spin' : ''}`} />
                <span>
                  {fetchingAi
                    ? 'AI đang phân tích...'
                    : isHR
                      ? 'AI Phân Tích Skill Gap/ROI & Soạn Duyệt'
                      : 'AI Gợi Ý Lộ Trình Học Của Tôi'}
                </span>
              </button>
            </div>
          </div>

          {showCertCamera && (
            <CertCameraScanner onCertificationScanned={handleCertScanned} />
          )}

          {(fetchingAi || Boolean(remindingCertId)) && (
            <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-800 flex items-center gap-2.5 shadow-xs">
              <RefreshCw className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
              <span>
                Trợ Lý UpCareer đang phân tích khoảng trống kỹ năng, Training ROI & đối chiếu Khung Năng lực (thường mất 10–25 giây)...
              </span>
            </div>
          )}

          {status && (
            <div
              className={`p-4 rounded-xl flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold border ${
                status.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {status.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{status.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatus(null)}
                className="text-slate-400 hover:text-slate-700 px-2 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Top Summary Cards from Real PostgreSQL */}
          <section
            className={`grid gap-4 sm:grid-cols-2 ${isHR ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}
          >
            <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase text-slate-500">
                Kỹ năng đang theo dõi
              </p>
              <p className="mt-2 text-3xl font-extrabold text-slate-900">
                {skills.length}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">Hồ sơ năng lực thực tế</p>
            </div>

            <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase text-slate-500">
                Chênh lệch TB (Skill Gap)
              </p>
              <p className="mt-2 text-3xl font-extrabold text-amber-600">
                {avgGapLevels.toFixed(1)}{' '}
                <span className="text-sm font-semibold text-slate-400">cấp</span>
              </p>
              <p className="mt-1 text-[11px] text-slate-400">Thang Khung năng lực 5 cấp</p>
            </div>

            <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase text-slate-500">
                Chứng chỉ chuyên môn
              </p>
              <p className="mt-2 text-3xl font-extrabold text-indigo-700">
                {certifications.length}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {certifications.filter((c) => c.expiryStatus === 'URGENT' || c.expiryStatus === 'EXPIRING_SOON').length} sắp hết hạn
              </p>
            </div>

            {isHR && (
              <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <p className="text-xs font-bold uppercase text-slate-500">
                  Hiệu suất Training ROI
                </p>
                <p className="mt-2 text-3xl font-extrabold text-emerald-600">
                  {roiSummary.roiPercent}%
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {roiSummary.totalPrograms} chương trình đào tạo
                </p>
              </div>
            )}
          </section>
          {/* HR ONLY: Semi-Automatic Approval Gate */}
          {isHR && (
            <SemiAutoApprovalPanel
              moduleFilter="TRAINING"
              title="Cổng Duyệt Lộ Trình Đào Tạo & Nhắc Hạn Chứng Chỉ"
              subtitle="Mọi lời nhắc gia hạn chứng chỉ hoặc đề xuất khóa học từ Trợ Lý UpCareer đều chờ HR rà soát và phê duyệt trước khi gửi email tới nhân sự."
              refreshTrigger={approvalRefresh}
              onApprovedSuccess={() => {
                void loadTrainingData();
              }}
            />
          )}

          {/* AI Personalized Roadmap & ROI Insight Output */}
          {aiRoadmap && (
            <section className="bg-white rounded-2xl border border-indigo-200 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-slate-900">
                    Phân Tích Skill Gap & Khuyến Nghị Lộ Trình Từ Trợ Lý UpCareer
                  </h2>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {aiRoadmap.roadmap.overallSummary}
                  </p>
                  {isHR && aiRoadmap.roadmap.roiInsight && (
                    <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mt-2">
                      <strong>Nhận định Training ROI:</strong> {aiRoadmap.roadmap.roiInsight}
                    </p>
                  )}
                </div>
              </div>

              {aiRoadmap.roadmap.recommendedRoadmap.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {aiRoadmap.roadmap.recommendedRoadmap.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                            item.priority === 'HIGH'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          Ưu tiên {item.priority} · ~{item.estimatedHours} giờ
                        </span>
                        <span className="font-semibold text-indigo-700">
                          {item.skillName}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {item.recommendedCourse}
                      </h3>
                      <p className="text-slate-600 leading-relaxed">{item.rationale}</p>
                      <p className="text-[11px] text-emerald-700 font-medium">
                        ✓ {item.studyAllowance}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Real Skill Gap Course Recommendations from PostgreSQL */}
          <section className="bg-white rounded-2xl border border-indigo-100 p-5 sm:p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {isHR
                      ? 'Tổng Hợp Khoảng Trống Kỹ Năng Toàn Công Ty'
                      : 'Khóa Học Đề Xuất Cá Nhân Hóa Dành Riêng Cho Bạn'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Đối chiếu trực tiếp dữ liệu năng lực nhân sự với{' '}
                    <Link
                      href="/knowledge-base"
                      className="text-indigo-600 font-semibold hover:underline"
                    >
                      Khung Năng Lực Kỹ sư IT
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
                Chưa phát hiện khoảng trống kỹ năng nào. Thêm kỹ năng hoặc bấm &ldquo;Khởi tạo kỹ năng mẫu&rdquo; bên dưới để xem đề xuất lộ trình!
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {courseRecs.map((rec: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/60 hover:bg-white transition-all flex flex-col justify-between gap-3"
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
                          ✓ Quyền lợi: {rec.study_allowance}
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
          </section>

          {/* Skill Gap Radar (PostgreSQL) & Certifications Table (PostgreSQL + Slot for Nhân's Camera) */}
          <section className="grid gap-6 lg:grid-cols-2">
            {/* Skill Matrix & Radar */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs min-w-0 overflow-hidden space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Biểu Đồ Khung Năng Lực (Skill Gap Radar)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Thang 1–5 cấp · Kéo thanh trượt để cập nhật trực tiếp cấp độ năng lực.
                  </p>
                </div>
                {isHR && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {skills.length === 0 && (
                      <button
                        type="button"
                        onClick={handleSeedSkills}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 cursor-pointer"
                      >
                        + Khởi tạo mẫu
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowSkillForm((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm kỹ năng</span>
                    </button>
                  </div>
                )}
              </div>

              {isHR && showSkillForm && (
                <form
                  onSubmit={handleAddSkill}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs"
                >
                  {employees.length > 0 && (
                    <select
                      value={skillForm.userId}
                      onChange={(e) =>
                        setSkillForm((p) => ({ ...p, userId: e.target.value }))
                      }
                      className="px-2.5 py-2 border border-slate-200 rounded-lg sm:col-span-4 bg-white"
                    >
                      {employees.map((emp) => (
                        <option key={emp.userId} value={emp.userId}>
                          Nhân sự: {emp.name} ({emp.email})
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    required
                    value={skillForm.skillName}
                    onChange={(e) =>
                      setSkillForm((p) => ({ ...p, skillName: e.target.value }))
                    }
                    placeholder="VD: Kubernetes & Docker"
                    className="px-2.5 py-2 border border-slate-200 rounded-lg sm:col-span-2 bg-white"
                  />
                  <select
                    value={skillForm.currentLevel}
                    onChange={(e) =>
                      setSkillForm((p) => ({ ...p, currentLevel: Number(e.target.value) }))
                    }
                    className="px-2 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {[1, 2, 3, 4, 5].map((lv) => (
                      <option key={lv} value={lv}>
                        Hiện tại: Cấp {lv}
                      </option>
                    ))}
                  </select>
                  <select
                    value={skillForm.requiredLevel}
                    onChange={(e) =>
                      setSkillForm((p) => ({ ...p, requiredLevel: Number(e.target.value) }))
                    }
                    className="px-2 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {[1, 2, 3, 4, 5].map((lv) => (
                      <option key={lv} value={lv}>
                        Mục tiêu: Cấp {lv}
                      </option>
                    ))}
                  </select>
                  <div className="sm:col-span-4 flex justify-end gap-2">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
                    >
                      Lưu kỹ năng
                    </button>
                  </div>
                </form>
              )}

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

              <div className="space-y-3 border-t border-slate-100 pt-4 max-h-80 overflow-y-auto pr-1">
                {skills.map((skill) => (
                  <div
                    key={skill.id}
                    className="grid gap-2 sm:grid-cols-12 items-center text-xs bg-slate-50/70 p-2.5 rounded-lg border border-slate-100"
                  >
                    <div className="sm:col-span-4 min-w-0">
                      <p className="font-bold text-slate-800 truncate">
                        {skill.skillName}
                      </p>
                      {isHR && (
                        <p className="text-[10px] text-slate-400 truncate">
                          {skill.employeeName}
                        </p>
                      )}
                    </div>

                    <label className="sm:col-span-3 text-slate-600">
                      Hiện tại: <strong>Cấp {skill.currentLevel}</strong>
                      <input
                        type="range"
                        min={1}
                        max={5}
                        step={1}
                        value={skill.currentLevel}
                        onChange={(e) =>
                          handleUpdateSkillLevel(
                            skill.id,
                            'currentLevel',
                            Number(e.target.value),
                          )
                        }
                        className="mt-1 block w-full"
                      />
                    </label>

                    <label className="sm:col-span-4 text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        Mục tiêu: <strong>Cấp {skill.requiredLevel}</strong>
                        {!isHR && <Lock className="w-3 h-3 text-slate-400" />}
                      </span>
                      <input
                        type="range"
                        min={1}
                        max={5}
                        step={1}
                        disabled={!isHR}
                        value={skill.requiredLevel}
                        onChange={(e) =>
                          handleUpdateSkillLevel(
                            skill.id,
                            'requiredLevel',
                            Number(e.target.value),
                          )
                        }
                        className="mt-1 block w-full disabled:opacity-50"
                      />
                    </label>

                    {isHR && (
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleDeleteSkill(skill.id)}
                          className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                          title="Xóa kỹ năng (Chỉ HR/Manager)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Certifications Table + Slot for Nhân's CertCameraScanner */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs min-w-0 overflow-hidden flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {isHR
                        ? 'Hồ Sơ Chứng Chỉ Chuyên Môn'
                        : 'Danh Sách Chứng Chỉ Của Tôi & Hiệu Lực'}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Tài trợ 100% lệ phí thi & gia hạn AWS, CKA, PSM, Google Cloud & ISTQB.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isHR && certifications.length === 0 && (
                      <button
                        type="button"
                        onClick={handleSeedCerts}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 cursor-pointer"
                      >
                        + Khởi tạo mẫu
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCertForm((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm chứng chỉ</span>
                    </button>
                  </div>
                </div>

                <div
                  id="cert-camera-scanner-slot"
                  className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Camera className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      <strong>Quét Chứng chỉ bằng Camera:</strong> Chụp trực tiếp ảnh chứng chỉ để tự động điền tên, đơn vị cấp & hạn hiệu lực gửi HR xác minh.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCertCamera((v) => !v)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer shrink-0"
                  >
                    {showCertCamera ? 'Ẩn Camera' : 'Mở Camera Quét'}
                  </button>
                </div>

                {showCertForm && (
                  <form
                    onSubmit={handleAddCertification}
                    className="p-4 rounded-xl bg-indigo-50/40 border border-indigo-200 grid gap-3 sm:grid-cols-2 text-xs"
                  >
                    {isHR && employees.length > 0 && (
                      <select
                        value={certForm.userId}
                        onChange={(e) =>
                          setCertForm((p) => ({ ...p, userId: e.target.value }))
                        }
                        className="px-3 py-2 rounded-lg border border-slate-200 bg-white sm:col-span-2"
                      >
                        {employees.map((emp) => (
                          <option key={emp.userId} value={emp.userId}>
                            Nhân sự sở hữu: {emp.name} ({emp.email})
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      required
                      value={certForm.name}
                      onChange={(e) => setCertForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Tên chứng chỉ (VD: AWS Solutions Architect) *"
                      className="px-3 py-2 rounded-lg border border-slate-200 bg-white"
                    />
                    <input
                      value={certForm.issuer}
                      onChange={(e) => setCertForm((p) => ({ ...p, issuer: e.target.value }))}
                      placeholder="Đơn vị cấp (VD: Amazon Web Services)"
                      className="px-3 py-2 rounded-lg border border-slate-200 bg-white"
                    />
                    <label className="font-semibold text-slate-600">
                      Ngày cấp *
                      <input
                        required
                        type="date"
                        value={certForm.issueDate}
                        onChange={(e) =>
                          setCertForm((p) => ({ ...p, issueDate: e.target.value }))
                        }
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-normal"
                      />
                    </label>
                    <label className="font-semibold text-slate-600">
                      Ngày hết hạn
                      <input
                        type="date"
                        value={certForm.expirationDate}
                        min={certForm.issueDate || undefined}
                        onChange={(e) =>
                          setCertForm((p) => ({ ...p, expirationDate: e.target.value }))
                        }
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-normal"
                      />
                    </label>
                    <input
                      value={certForm.credentialId}
                      onChange={(e) =>
                        setCertForm((p) => ({ ...p, credentialId: e.target.value }))
                      }
                      placeholder="Mã chứng chỉ / Credential ID (không bắt buộc)"
                      className="px-3 py-2 rounded-lg border border-slate-200 bg-white sm:col-span-2"
                    />
                    <div className="sm:col-span-2 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCertForm(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
                      >
                        Lưu chứng chỉ
                      </button>
                    </div>
                  </form>
                )}

                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên chứng chỉ, đơn vị cấp hoặc nhân sự..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
                />

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[460px] text-left text-xs">
                    <thead className="bg-slate-100 text-slate-600 font-bold">
                      <tr>
                        <th className="p-2.5">Chứng chỉ</th>
                        <th className="p-2.5">Hết hạn</th>
                        <th className="p-2.5">Trạng thái</th>
                        <th className="p-2.5 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCertifications.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-slate-400">
                            Chưa có chứng chỉ nào trong cơ sở dữ liệu.
                          </td>
                        </tr>
                      ) : (
                        filteredCertifications.map((cert) => {
                          const badge = getExpiryBadge(cert);
                          return (
                            <tr
                              key={cert.id}
                              className="border-b border-slate-100 last:border-0 hover:bg-slate-50/50"
                            >
                              <td className="p-2.5">
                                <p className="font-bold text-slate-900">{cert.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {cert.issuer || 'Tổ chức chuyên môn'}
                                  {isHR ? ` · ${cert.employeeName}` : ''}
                                </p>
                              </td>
                              <td className="p-2.5 whitespace-nowrap">
                                {formatDate(cert.expirationDate)}
                              </td>
                              <td className="p-2.5 space-y-1">
                                <span
                                  className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                                <div>
                                  <span
                                    className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                      cert.approvalStatus === 'APPROVED'
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : cert.approvalStatus === 'REJECTED'
                                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                                    }`}
                                  >
                                    {cert.approvalStatus === 'APPROVED'
                                      ? '✓ HR đã xác minh'
                                      : cert.approvalStatus === 'REJECTED'
                                        ? '✕ Từ chối'
                                        : '⏳ Chờ HR duyệt'}
                                  </span>
                                </div>
                              </td>
                              <td className="p-2.5 text-right whitespace-nowrap space-x-2">
                                {isHR && cert.approvalStatus === 'PENDING_APPROVAL' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleVerifyCertification(cert.id, 'APPROVED')
                                      }
                                      className="font-semibold text-emerald-600 hover:text-emerald-800 cursor-pointer"
                                    >
                                      Duyệt
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleVerifyCertification(cert.id, 'REJECTED')
                                      }
                                      className="font-semibold text-amber-700 hover:text-amber-900 cursor-pointer"
                                    >
                                      Từ chối
                                    </button>
                                  </>
                                )}
                                {isHR && cert.approvalStatus !== 'REJECTED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleDraftCertReminder(cert.id)}
                                    disabled={remindingCertId === cert.id}
                                    className="font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer disabled:opacity-50"
                                  >
                                    {remindingCertId === cert.id ? 'Đang soạn...' : 'Nhắc hạn AI'}
                                  </button>
                                )}
                                {(isHR || cert.approvalStatus !== 'APPROVED') && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCertification(cert.id)}
                                    className="font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
                                  >
                                    Xóa
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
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

          {/* HR / MANAGER ONLY: REAL POSTGRESQL TRAINING ROI ANALYTICS & BAR CHART */}
          {isHR && (
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Biểu Đồ Hiệu Quả Đầu Tư Đào Tạo (Training ROI)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Công thức: ROI (%) = ((Giá trị mang lại − Chi phí đào tạo) / Chi phí) × 100%
                  </p>
                </div>
              </div>

              {isHR && (
                <div className="flex items-center gap-2 flex-wrap">
                  {roiItems.length === 0 && (
                    <button
                      type="button"
                      onClick={handleSeedRoi}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-pointer"
                    >
                      + Khởi tạo ROI mẫu
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowRoiForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showRoiForm ? 'Đóng form' : 'Thêm bản ghi ROI'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs font-bold text-slate-500 flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5 text-slate-400" />
                  <span>Tổng chi phí đào tạo</span>
                </div>
                <div className="mt-1.5 text-xl font-extrabold text-slate-900">
                  {formatCurrencyVnd(roiSummary.totalCost)}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200">
                <div className="text-xs font-bold text-emerald-700">
                  Tổng giá trị mang lại
                </div>
                <div className="mt-1.5 text-xl font-extrabold text-emerald-700">
                  {formatCurrencyVnd(roiSummary.totalBenefit)}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-200">
                <div className="text-xs font-bold text-indigo-700">
                  Lợi ích ròng & ROI Tổng
                </div>
                <div className="mt-1.5 text-xl font-extrabold text-indigo-700">
                  {formatCurrencyVnd(roiSummary.netValue)}{' '}
                  <span className="text-sm">({roiSummary.roiPercent}%)</span>
                </div>
              </div>
            </div>

            {isHR && showRoiForm && (
              <form
                onSubmit={handleAddRoi}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
              >
                {employees.length > 0 && (
                  <select
                    value={roiForm.userId}
                    onChange={(e) =>
                      setRoiForm((p) => ({ ...p, userId: e.target.value }))
                    }
                    className="px-3 py-2 border border-slate-200 rounded-lg bg-white sm:col-span-2 lg:col-span-4"
                  >
                    {employees.map((emp) => (
                      <option key={emp.userId} value={emp.userId}>
                        Nhân sự phụ trách / thụ hưởng: {emp.name} ({emp.email})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  required
                  value={roiForm.trainingName}
                  onChange={(e) =>
                    setRoiForm((p) => ({ ...p, trainingName: e.target.value }))
                  }
                  placeholder="Tên chương trình đào tạo *"
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white sm:col-span-2"
                />
                <input
                  required
                  type="number"
                  min={0}
                  value={roiForm.cost}
                  onChange={(e) =>
                    setRoiForm((p) => ({ ...p, cost: Number(e.target.value) }))
                  }
                  placeholder="Chi phí (VNĐ)"
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
                <input
                  required
                  type="number"
                  min={0}
                  value={roiForm.benefit}
                  onChange={(e) =>
                    setRoiForm((p) => ({ ...p, benefit: Number(e.target.value) }))
                  }
                  placeholder="Giá trị mang lại (VNĐ)"
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
                <input
                  value={roiForm.description}
                  onChange={(e) =>
                    setRoiForm((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="Mô tả tác động thực tế sau đào tạo..."
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white sm:col-span-3"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  Lưu Training ROI
                </button>
              </form>
            )}

            {roiItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                Chưa có bản ghi Training ROI nào trong cơ sở dữ liệu.
              </div>
            ) : (
              <div className="space-y-3.5">
                {roiItems.map((item) => {
                  const costWidth = Math.max(4, Math.round((item.cost / maxRoiBarValue) * 100));
                  const benefitWidth = Math.max(
                    4,
                    Math.round((item.benefit / maxRoiBarValue) * 100),
                  );
                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2.5 text-xs"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-slate-900 text-sm">
                            {item.trainingName}
                          </span>
                          {item.description && (
                            <p className="text-slate-500 mt-0.5">{item.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span
                            className={`font-mono font-bold px-2.5 py-1 rounded-full text-[11px] ${
                              item.roiPercent >= 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            ROI: {item.roiPercent}%
                          </span>
                          {isHR && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  editingRoiId === item.id
                                    ? setEditingRoiId(null)
                                    : startEditRoi(item)
                                }
                                className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                                title="Chỉnh sửa bản ghi ROI"
                              >
                                {editingRoiId === item.id ? (
                                  <X className="w-4 h-4" />
                                ) : (
                                  <Pencil className="w-4 h-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRoi(item.id)}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Xóa bản ghi ROI"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isHR && editingRoiId === item.id && (
                        <div className="p-3 rounded-lg bg-white border border-emerald-200 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                          <input
                            type="text"
                            value={editRoiForm.trainingName}
                            onChange={(e) =>
                              setEditRoiForm((p) => ({
                                ...p,
                                trainingName: e.target.value,
                              }))
                            }
                            className="px-2.5 py-1.5 border border-slate-200 rounded-lg sm:col-span-2"
                            placeholder="Tên chương trình"
                          />
                          <input
                            type="number"
                            min={0}
                            value={editRoiForm.cost}
                            onChange={(e) =>
                              setEditRoiForm((p) => ({
                                ...p,
                                cost: Number(e.target.value),
                              }))
                            }
                            className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                            placeholder="Chi phí"
                          />
                          <input
                            type="number"
                            min={0}
                            value={editRoiForm.benefit}
                            onChange={(e) =>
                              setEditRoiForm((p) => ({
                                ...p,
                                benefit: Number(e.target.value),
                              }))
                            }
                            className="px-2.5 py-1.5 border border-slate-200 rounded-lg"
                            placeholder="Lợi ích"
                          />
                          <input
                            type="text"
                            value={editRoiForm.description}
                            onChange={(e) =>
                              setEditRoiForm((p) => ({
                                ...p,
                                description: e.target.value,
                              }))
                            }
                            className="px-2.5 py-1.5 border border-slate-200 rounded-lg sm:col-span-3"
                            placeholder="Mô tả tác động"
                          />
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingRoiId(null)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 cursor-pointer"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEditRoi(item.id)}
                              disabled={submitting}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                            >
                              Lưu
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="w-20 text-[11px] text-slate-500 shrink-0">
                            Chi phí:
                          </span>
                          <div className="flex-1 bg-slate-200 rounded-full h-2.5 overflow-hidden">
                            <div
                              className="h-full bg-amber-500 rounded-full"
                              style={{ width: `${costWidth}%` }}
                            />
                          </div>
                          <span className="w-28 text-right font-mono font-semibold text-slate-700 shrink-0">
                            {formatCurrencyVnd(item.cost)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-20 text-[11px] text-slate-500 shrink-0">
                            Lợi ích:
                          </span>
                          <div className="flex-1 bg-slate-200 rounded-full h-2.5 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full"
                              style={{ width: `${benefitWidth}%` }}
                            />
                          </div>
                          <span className="w-28 text-right font-mono font-semibold text-emerald-700 shrink-0">
                            {formatCurrencyVnd(item.benefit)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          )}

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
                    Trợ Lý UpCareer đối chiếu chính sách đào tạo để soạn nháp email vào Cổng Duyệt phía trên trước khi gửi tới nhân sự.
                  </p>
                </div>
              </div>

              <form onSubmit={handleDraftManualReminder} className="space-y-4">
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
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm"
                        value={reminderData.employeeName}
                        onChange={(e) =>
                          setReminderData({ ...reminderData, employeeName: e.target.value })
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
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm"
                        value={reminderData.employeeEmail}
                        onChange={(e) =>
                          setReminderData({ ...reminderData, employeeEmail: e.target.value })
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
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm"
                        value={reminderData.courseName}
                        onChange={(e) =>
                          setReminderData({ ...reminderData, courseName: e.target.value })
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
                        className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm"
                        value={reminderData.dueDate}
                        onChange={(e) =>
                          setReminderData({ ...reminderData, dueDate: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl transition shadow-xs flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {submitting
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
