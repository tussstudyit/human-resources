'use client';

import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { isAxiosError } from 'axios';
import { RecruitmentWorkspace, views, type View } from './RecruitmentWorkspace';
import CandidateList from './CandidateList';
import { stage, stages } from './stage';
import { useAuthStore } from '@/store/useAuthStore';
import './recruitment.css';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Briefcase,
  Plus,
  Search,
  RefreshCw,
  Edit,
  SlidersHorizontal,
  ExternalLink,
  Download,
  Menu,
  X,
  ScanText,
  ChartNoAxesColumn,
  CalendarCheck,
  ClipboardCheck,
  Columns3,
  List,
  Archive,
  LayoutDashboard,
  Sun,
  Moon,
  ChevronRight,
  ChevronDown,
  Users,
  LogOut,
  CodeXml,
  Globe,
} from 'lucide-react';
import { JobPost, Candidate } from '@/types/recruitment';
import {
  getAutomationHealth,
  getAdminJobs,
  getAllCandidates,
  getJobCandidates,
  updateJob,
} from '@/lib/api/recruitment';
import RecruitmentKanbanBoard from './RecruitmentKanbanBoard';
import CandidateDetailModal from './CandidateDetailModal';
import JobManageModal from './JobManageModal';
import ExamAdmin from '@/components/assessment/ExamAdmin';
import { EXAM_ROOT, goTo, isExamPath } from '@/components/assessment/routes';
import { useToastStore } from '@/store/useToastStore';

export default function RecruitmentAdminClient() {
  // Exams have their own address, the other views do not.
  const onExams = isExamPath(usePathname());
  const [chosen, setView] = useState<View>('board');
  const view: View = onExams ? 'tests' : chosen;
  const [jobs, setJobs] = useState<JobPost[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>('ALL');
  const candidateRequest = useRef(0);
  const [loadedJobId, setLoadedJobId] = useState<string | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [jobQuery, setJobQuery] = useState('');
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const { ready } = await getAutomationHealth();
        if (active) setOnline(ready);
      } catch {
        if (active) setOnline(null);
      }
    }
    void check();
    const timer = setInterval(check, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [scoreFilter, setScoreFilter] = useState<
    'ALL' | 'TOP' | 'MEDIUM' | 'LOW' | 'UNSCORED'
  >('ALL');
  const [expFilter, setExpFilter] = useState<
    'ALL' | 'JUNIOR' | 'MIDDLE' | 'SENIOR' | 'UNKNOWN'
  >('ALL');
  const [jobError, setJobError] = useState(false);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [loadingCandidates, setLoadingCandidates] = useState(true);

  // Modals state
  const [plannedSlot, setPlannedSlot] = useState<string>();
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(
    null,
  );
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [isJobModalOpen, setIsJobModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<JobPost | null>(null);

  const { showToast } = useToastStore();

  // Load Admin Jobs
  const fetchJobs = useCallback(() => {
    return getAdminJobs()
      .then((data) => {
        setJobError(false);
        setJobs(data);
        setSelectedJobId((current) =>
          current === 'ALL' || data.some((job) => job.id === current)
            ? current
            : 'ALL',
        );
      })
      .catch(() => {
        setJobError(true);
        showToast({
          type: 'error',
          title: 'Lỗi nạp dữ liệu',
          message: 'Không thể tải danh sách việc làm quản trị.',
        });
      })
      .finally(() => setLoadingJobs(false));
  }, [showToast]);

  // Load Candidates for Selected Job
  const fetchCandidates = useCallback(
    (jobId: string, silent = false, signal?: AbortSignal) => {
      const request = ++candidateRequest.current;
      const pending =
        jobId === 'ALL'
          ? getAllCandidates(signal)
          : getJobCandidates(jobId, signal);
      return pending
        .then((data) => {
          if (signal?.aborted || request !== candidateRequest.current) return;
          setLoadError(false);
          setCandidates(data);
          setLoadedJobId(jobId);
          // Cập nhật cả modal chi tiết nếu đang mở ứng viên đó
          setSelectedCandidate((curr) => {
            if (!curr) return null;
            const found = data.find((c) => c.id === curr.id);
            return found || curr;
          });
        })
        .catch((err: unknown) => {
          if (signal?.aborted || request !== candidateRequest.current) return;
          if (!silent && request === candidateRequest.current) {
            setLoadError(true);
            console.error('Lỗi tải danh sách ứng viên:', err);
            showToast({
              type: 'error',
              title: 'Lỗi nạp ứng viên',
              message:
                isAxiosError(err) && err.response?.status === 429
                  ? 'Đang tải quá nhiều lần. Vui lòng chờ một phút rồi thử lại.'
                  : 'Không thể tải danh sách ứng viên. Vui lòng thử làm mới.',
            });
          }
        })
        .finally(() => {
          if (!signal?.aborted && request === candidateRequest.current)
            setLoadingCandidates(false);
        });
    },
    [showToast],
  );

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchCandidates(selectedJobId, false, controller.signal);
    return () => controller.abort();
  }, [selectedJobId, fetchCandidates]);

  const chooseJob = (id: string) => {
    if (id === selectedJobId) return;
    setLoadedJobId(null);
    setCandidates([]);
    setSelectedCandidate(null);
    setLoadError(false);
    setLoadingCandidates(true);
    setSelectedJobId(id);
  };

  const hasPending = candidates.some((c) => c.aiStatus === 'PENDING');
  // Auto-polling theo thời gian thực khi có hồ sơ đang ở trạng thái PENDING (AI đang chấm)
  useEffect(() => {
    if (!hasPending || !selectedJobId) return;

    let pollCount = 0;
    // AI retries can exceed a minute. Keep refreshing through the backend's
    // 15-minute watchdog, including its next reconciliation tick.
    const maxPolls = 384; // 16 minutes at 2.5 seconds per poll

    const interval = setInterval(async () => {
      pollCount++;
      if (pollCount > maxPolls) {
        clearInterval(interval);
        return;
      }
      await fetchCandidates(selectedJobId, true);
    }, 2500);

    return () => clearInterval(interval);
  }, [hasPending, selectedJobId, fetchCandidates]);

  useEffect(() => {
    if (view === 'board' || hasPending) return;
    const timer = setInterval(() => {
      if (!document.hidden) void fetchCandidates(selectedJobId, true);
    }, 20000);
    return () => clearInterval(timer);
  }, [view, hasPending, selectedJobId, fetchCandidates]);

  // Jobs and profiles load independently. Prefer the current profile snapshot
  // when it covers the position, even if the jobs response arrives last.
  const jobCounts = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of candidates)
      totals.set(row.jobId, (totals.get(row.jobId) ?? 0) + 1);
    return new Map(
      jobs.map((job) => [
        job.id,
        loadedJobId === 'ALL' || job.id === loadedJobId
          ? (totals.get(job.id) ?? 0)
          : (job._count?.candidates ?? 0),
      ]),
    );
  }, [jobs, candidates, loadedJobId]);

  const currentJob = jobs.find((j) => j.id === selectedJobId);
  const jobTitles = useMemo(
    () => Object.fromEntries(jobs.map((job) => [job.id, job.title])),
    [jobs],
  );

  // Toggle Job status OPEN / CLOSED
  const handleToggleJobStatus = async () => {
    if (!currentJob) return;
    const nextStatus = currentJob.status === 'OPEN' ? 'CLOSED' : 'OPEN';
    try {
      const updated = await updateJob(currentJob.id, { status: nextStatus });
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      showToast({
        type: 'info',
        title: 'Cập nhật trạng thái',
        message: `Đã đổi trạng thái vị trí sang ${nextStatus}`,
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Cập nhật thất bại',
        message: 'Không thể thay đổi trạng thái tuyển dụng.',
      });
    }
  };

  const showScoringFilters =
    view !== 'calendar' && view !== 'mail' && view !== 'tests';
  // Filter candidates by search query, AI score and experience
  const filteredCandidates = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return candidates.filter((c) => {
      // 1. Text Search
      if (q) {
        const nameMatch = (c.name || '').toLowerCase().includes(q);
        const emailMatch = (c.email || '').toLowerCase().includes(q);
        const phoneMatch = c.phone?.toLowerCase().includes(q);
        let skillsMatch = false;

        const parsed = c.parsedSkillsJson;
        if (Array.isArray(parsed)) {
          skillsMatch = parsed.some((s) => s.toLowerCase().includes(q));
        } else if (
          parsed &&
          typeof parsed === 'object' &&
          Array.isArray(parsed.skills)
        ) {
          skillsMatch = parsed.skills.some((s) => s.toLowerCase().includes(q));
        }

        if (!nameMatch && !emailMatch && !phoneMatch && !skillsMatch) {
          return false;
        }
      }

      if (!showScoringFilters) return true;
      // 2. Score Filter
      if (scoreFilter === 'UNSCORED' && c.matchScore != null) return false;
      if (!['ALL', 'UNSCORED'].includes(scoreFilter) && c.matchScore == null)
        return false;
      const score = c.matchScore ?? 0;
      if (scoreFilter === 'TOP' && score < 80) return false;
      if (scoreFilter === 'MEDIUM' && (score < 50 || score >= 80)) return false;
      if (scoreFilter === 'LOW' && score >= 50) return false;

      // 3. Experience Filter
      if (expFilter === 'UNKNOWN' && c.experienceYears != null) return false;
      if (!['ALL', 'UNKNOWN'].includes(expFilter) && c.experienceYears == null)
        return false;
      const exp = c.experienceYears ?? 0;
      if (expFilter === 'JUNIOR' && exp >= 2) return false;
      if (expFilter === 'MIDDLE' && (exp < 2 || exp > 5)) return false;
      if (expFilter === 'SENIOR' && exp <= 5) return false;

      return true;
    });
  }, [candidates, searchQuery, scoreFilter, expFilter, showScoringFilters]);

  // Xuất dữ liệu ứng viên ra định dạng CSV chuẩn UTF-8 BOM cho Excel
  const handleExportCsv = () => {
    if (visible.length === 0) {
      showToast({
        type: 'warning',
        title: 'Chưa có dữ liệu',
        message:
          'Không có ứng viên nào phù hợp với bộ lọc hiện tại để xuất file.',
      });
      return;
    }

    const headers = [
      'STT',
      'Họ và tên',
      'Email',
      'Số điện thoại',
      'Vị trí',
      'Điểm AI Match (%)',
      'Trạng thái AI',
      'Số năm kinh nghiệm',
      'Kỹ năng',
      'Ngày nộp',
    ];

    const rows = visible.map((c, idx) => {
      let skills = '';
      const parsed = c.parsedSkillsJson;
      if (Array.isArray(parsed)) skills = parsed.join('; ');
      else if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray(parsed.skills)
      ) {
        skills = parsed.skills.join('; ');
      }

      return [
        idx + 1,
        `"${c.name.replace(/"/g, '""')}"`,
        `"${c.email}"`,
        `"${c.phone || ''}"`,
        `"${(jobTitles[c.jobId] || '').replace(/"/g, '""')}"`,
        c.matchScore ?? '',
        c.aiStatus,
        c.experienceYears !== null && c.experienceYears !== undefined
          ? c.experienceYears
          : '',
        `"${skills.replace(/"/g, '""')}"`,
        `"${new Date(c.createdAt).toLocaleDateString('vi-VN')}"`,
      ].join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `ung_vien_${(currentJob?.title || 'tat_ca_vi_tri').replace(/\s+/g, '_')}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast({
      type: 'success',
      title: 'Xuất file thành công',
      message: `Đã xuất ${visible.length} hồ sơ ứng viên ra file CSV.`,
    });
  };

  const handleCandidateUpdated = (updated: Candidate) => {
    setCandidates((prev) =>
      prev.map((c) => (c.id === updated.id ? updated : c)),
    );
    setSelectedCandidate(updated);
  };

  const statsSummary = useMemo(() => {
    const total = candidates.length;
    const scores = candidates.flatMap((c) =>
      typeof c.matchScore === 'number' ? [c.matchScore] : [],
    );
    const evaluated = scores.length;
    const interview = candidates.filter((c) => stage(c) === 'interview').length;
    const avgScore = evaluated
      ? Math.round((scores.reduce((sum, n) => sum + n, 0) * 10) / evaluated) /
        10
      : null;

    return { total, interview, avgScore };
  }, [candidates]);

  const [layout, setLayout] = useState<'list' | 'columns'>('list');
  const [filters, setFilters] = useState(false);
  const [phase, setPhase] = useState<'' | keyof typeof stages>('');
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('uc-hr-theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [menu, setMenu] = useState(false);
  const [positions, setPositions] = useState(false);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const activeFilters =
    Number(scoreFilter !== 'ALL') +
    Number(expFilter !== 'ALL') +
    Number(!!phase);
  const visible =
    showScoringFilters && phase
      ? filteredCandidates.filter((row) => stage(row) === phase)
      : filteredCandidates;
  const reset = () => {
    setPhase('');
    setScoreFilter('ALL');
    setExpFilter('ALL');
    setSearchQuery('');
  };
  const openCandidate = (row: Candidate, slot?: string) => {
    // Kept as it was: someone who leaves the filter stays in the queue.
    setQueueIds(visible.map((c) => c.id));
    setPlannedSlot(slot);
    setSelectedCandidate(row);
  };
  const openById = async (id: string) => {
    const known = candidates.find((c) => c.id === id);
    try {
      const row = known ?? (await getAllCandidates()).find((c) => c.id === id);
      if (row) openCandidate(row);
    } catch {
      showToast({
        type: 'error',
        title: 'Không mở được hồ sơ',
        message: 'Vui lòng thử lại.',
      });
    }
  };
  const navigate = (next: View) => {
    if (next === 'tests') goTo(EXAM_ROOT);
    else {
      if (onExams) goTo('/recruitment');
      setView(next);
    }
    setMenu(false);
    setPositions(false);
  };
  const shortcuts = [
    ['Hồ sơ', statsSummary.total, Users, 'blue', ''],
    [
      'Cần xem xét',
      candidates.filter((c) => stage(c) === 'review').length,
      ClipboardCheck,
      'amber',
      'review',
    ],
    [
      'Đang chấm',
      candidates.filter((c) => stage(c) === 'pending').length,
      ScanText,
      'purple',
      'pending',
    ],
    [
      'Đã hẹn lịch',
      statsSummary.interview,
      CalendarCheck,
      'green',
      'interview',
    ],
  ] as const;
  const title = views.find(([key]) => key === view)?.[1];
  const fresh = () => {
    setLoadingJobs(true);
    setLoadingCandidates(true);
    void fetchJobs();
    void fetchCandidates(selectedJobId);
  };
  return (
    <div className="uc-admin" data-theme={dark ? 'dark' : 'light'}>
      <aside className="uc-rail">
        <div className="uc-brandline">
          <Link href="/careers" className="uc-logo">
            <CodeXml aria-hidden />
            <span>
              <em>Up</em>Career
            </span>
          </Link>
          <button
            className="uc-btn uc-menu"
            aria-expanded={menu}
            aria-label="Menu tuyển dụng"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
        <div className="uc-railbody" data-open={menu}>
          <nav aria-label="Không gian tuyển dụng">
            <p>Tuyển dụng</p>
            {views.map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                aria-pressed={
                  view === key && (view !== 'board' || phase !== 'talentPool')
                }
                onClick={() => {
                  if (key === 'board' && phase === 'talentPool') setPhase('');
                  navigate(key);
                }}
              >
                <Icon size={18} aria-hidden />
                {label}
                {key === 'score' && hasPending && <span className="uc-pulse" />}
              </button>
            ))}
            <button
              aria-pressed={view === 'board' && phase === 'talentPool'}
              onClick={() => {
                navigate('board');
                reset();
                setPhase('talentPool');
                setFilters(true);
              }}
            >
              <Archive size={18} />
              Kho nhân tài
            </button>
            <p>Liên kết</p>
            <Link href="/dashboard">
              <LayoutDashboard size={18} />
              Tổng quan HR
            </Link>
            <Link href="/careers">
              <Globe size={18} />
              Trang việc làm
              <ExternalLink className="ml-auto" size={14} />
            </Link>
          </nav>
          <div className="uc-railfoot">
            <button
              onClick={() => {
                setDark(!dark);
                try {
                  localStorage.setItem('uc-hr-theme', dark ? 'light' : 'dark');
                } catch {}
              }}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
              {dark ? 'Giao diện sáng' : 'Giao diện tối'}
            </button>
            <div className="uc-user">
              <span className="uc-avatar" data-color="blue">
                {user?.fullName?.slice(0, 1) || 'H'}
              </span>
              <div>
                <strong>{user?.fullName || 'Nhân sự'}</strong>
                <div className="uc-muted">
                  {user?.role === 'MANAGER' ? 'Quản lý' : 'Quản trị HR'}
                </div>
              </div>
              <button aria-label="Đăng xuất" title="Đăng xuất" onClick={logout}>
                <LogOut size={17} />
              </button>
            </div>
          </div>
        </div>
      </aside>
      <main className="uc-content">
        <header className="uc-titlebar">
          <div>
            <div className="uc-breadcrumb">
              Tuyển dụng <ChevronRight size={14} /> {title}
            </div>
            <h1>
              {view === 'board'
                ? 'Hồ sơ ứng tuyển'
                : view === 'tests'
                  ? 'Quản trị bài thi'
                  : title}
            </h1>
          </div>
          <div className="uc-actions">
            <span
              role="status"
              className="uc-health"
              data-color={online === null ? 'gray' : online ? 'green' : 'red'}
            >
              {online === null
                ? 'Đang kiểm tra tự động hóa'
                : online
                  ? 'Hệ thống tự động sẵn sàng'
                  : 'Tạm mất kết nối tự động hóa'}
            </span>
            {view !== 'tests' && (
            <button
              className="uc-btn"
              onClick={handleExportCsv}
              disabled={!visible.length}
            >
              <Download size={16} />
              Xuất CSV ({visible.length})
            </button>
            )}
            <button
              className="uc-btn uc-primary"
              onClick={() => {
                setEditingJob(null);
                setIsJobModalOpen(true);
              }}
            >
              <Plus size={17} />
              Đăng tin
            </button>
          </div>
        </header>
        {showScoringFilters && !loadError && (
          <div className="uc-stats">
            {shortcuts.map(([text, count, Icon, color, key]) => (
              <button
                key={text}
                className="uc-sheet"
                aria-label={'Lọc ' + text.toLowerCase()}
                aria-pressed={phase === key}
                onClick={() => {
                  reset();
                  setPhase(key);
                  navigate('board');
                }}
              >
                <span className="uc-stat-icon" data-color={color}>
                  <Icon size={21} />
                </span>
                <span>
                  <span className="uc-muted">{text}</span>
                  <strong>{loadingCandidates ? '…' : count}</strong>
                </span>
              </button>
            ))}
            <div className="uc-sheet">
              <span className="uc-stat-icon" data-color="blue">
                <ChartNoAxesColumn size={21} />
              </span>
              <span>
                <span className="uc-muted">Điểm TB</span>
                <strong>
                  {loadingCandidates
                    ? '…'
                    : statsSummary.avgScore == null
                      ? '—'
                      : statsSummary.avgScore + '%'}
                </strong>
              </span>
            </div>
          </div>
        )}
        {view === 'tests' ? (
          <ExamAdmin
            openCandidate={(id) => void openById(id)}
            profileOpen={!!selectedCandidate}
          />
        ) : (
          <>
        <div className="uc-toolbar">
          <label className="uc-search">
            <Search size={17} />
            <input
              type="search"
              aria-label="Tìm ứng viên"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tên, email, kỹ năng…"
            />
          </label>
          <div
            className="uc-picker"
            onKeyDown={(e) => {
              if (e.key === 'Escape') setPositions(false);
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget))
                setPositions(false);
            }}
          >
            <button
              className="uc-btn"
              aria-expanded={positions}
              onClick={() => setPositions(!positions)}
            >
              <span className="truncate">
                {currentJob?.title || 'Tất cả vị trí'}
              </span>
              <span className="uc-muted">
                {currentJob
                  ? jobCounts.get(currentJob.id)
                  : Array.from(jobCounts.values()).reduce(
                      (a, b) => a + b,
                      0,
                    )}{' '}
                CV
              </span>
              <ChevronDown size={16} />
            </button>
            {positions && (
              <div className="uc-options uc-sheet">
                <input
                  type="search"
                  className="uc-btn"
                  aria-label="Tìm vị trí"
                  placeholder="Tìm vị trí"
                  value={jobQuery}
                  onChange={(e) => setJobQuery(e.target.value)}
                />
                {[
                  { id: 'ALL', title: 'Tất cả vị trí' },
                  ...jobs.filter((j) =>
                    j.title
                      .toLowerCase()
                      .includes(jobQuery.trim().toLowerCase()),
                  ),
                ].map((job) => (
                  <button
                    key={job.id}
                    aria-pressed={job.id === selectedJobId}
                    onClick={() => {
                      chooseJob(job.id);
                      setPositions(false);
                      setJobQuery('');
                    }}
                  >
                    {job.title}
                    {job.id !== 'ALL' && (
                      <span className="uc-muted">
                        {jobCounts.get(job.id)} CV
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          {showScoringFilters && (
            <button
              className="uc-btn"
              aria-expanded={filters}
              onClick={() => setFilters(!filters)}
            >
              <SlidersHorizontal size={16} />
              Bộ lọc{activeFilters ? ' (' + activeFilters + ')' : ''}
            </button>
          )}
          <button
            aria-label="Làm mới danh sách"
            title="Làm mới"
            className="uc-btn"
            onClick={fresh}
            disabled={loadingCandidates || loadingJobs}
          >
            <RefreshCw
              size={16}
              className={loadingCandidates ? 'animate-spin' : ''}
            />
          </button>
          {view === 'board' && (
            <div className="uc-segment">
              <button
                aria-pressed={layout === 'list'}
                onClick={() => setLayout('list')}
              >
                <List size={16} />
                Danh sách
              </button>
              <button
                aria-pressed={layout === 'columns'}
                onClick={() => setLayout('columns')}
              >
                <Columns3 size={16} />
                Theo cột
              </button>
            </div>
          )}
        </div>
        {currentJob && (
          <div className="uc-actions">
            <strong>{currentJob.title}</strong>
            <button
              className="uc-btn"
              aria-label="Chỉnh sửa tin tuyển dụng"
              onClick={() => {
                setEditingJob(currentJob);
                setIsJobModalOpen(true);
              }}
            >
              <Edit size={15} />
              Sửa tin
            </button>
            <button className="uc-btn" onClick={handleToggleJobStatus}>
              {currentJob.status === 'OPEN' ? 'Đóng tuyển' : 'Mở lại tin'}
            </button>
          </div>
        )}
        {showScoringFilters && (filters || phase) && (
          <div className="uc-sheet uc-filters">
            <div>
              <label htmlFor="uc-stage">Trạng thái</label>
              <select
                id="uc-stage"
                value={phase}
                onChange={(e) => setPhase(e.target.value as typeof phase)}
              >
                <option value="">Tất cả</option>
                {Object.entries(stages).map(([key, [text]]) => (
                  <option key={key} value={key}>
                    {text}
                  </option>
                ))}
              </select>
              <button className="uc-btn" onClick={reset}>
                Đặt lại bộ lọc
              </button>
            </div>
            {filters && (
              <>
                <div>
                  <span>Điểm AI</span>
                  {(
                    [
                      ['ALL', 'Tất cả'],
                      ['TOP', 'Xuất sắc (≥ 80%)'],
                      ['MEDIUM', 'Tiềm năng (50–79%)'],
                      ['LOW', '< 50%'],
                      ['UNSCORED', 'Chưa có điểm'],
                    ] as const
                  ).map(([key, text]) => (
                    <button
                      key={key}
                      aria-pressed={scoreFilter === key}
                      onClick={() =>
                        setScoreFilter(scoreFilter === key ? 'ALL' : key)
                      }
                    >
                      {text}
                    </button>
                  ))}
                </div>
                <div>
                  <span>Kinh nghiệm</span>
                  {(
                    [
                      ['ALL', 'Tất cả'],
                      ['JUNIOR', 'Junior (< 2 năm)'],
                      ['MIDDLE', 'Middle (2–5 năm)'],
                      ['SENIOR', 'Senior (> 5 năm)'],
                      ['UNKNOWN', 'Chưa rõ kinh nghiệm'],
                    ] as const
                  ).map(([key, text]) => (
                    <button
                      key={key}
                      aria-pressed={expFilter === key}
                      onClick={() =>
                        setExpFilter(expFilter === key ? 'ALL' : key)
                      }
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        {loadingCandidates || loadingJobs ? (
          <div
            role="status"
            className="uc-sheet uc-empty motion-safe:animate-pulse"
          >
            Đang tải hồ sơ…
          </div>
        ) : loadError || jobError ? (
          <div role="alert" className="uc-sheet uc-empty">
            Không tải được dữ liệu tuyển dụng.{' '}
            <button className="uc-btn" onClick={fresh}>
              Thử lại
            </button>
          </div>
        ) : !jobs.length ? (
          <div className="uc-sheet uc-empty">
            <Briefcase />
            Chưa có vị trí tuyển dụng nào. Hãy đăng tin đầu tiên để nhận CV.
          </div>
        ) : view !== 'board' ? (
          <RecruitmentWorkspace
            view={view}
            rows={visible}
            titles={jobTitles}
            open={openCandidate}
          />
        ) : layout === 'columns' ? (
          <RecruitmentKanbanBoard
            candidates={visible}
            jobTitles={selectedJobId === 'ALL' ? jobTitles : undefined}
            onSelectCandidate={openCandidate}
          />
        ) : (
          <CandidateList
            candidates={visible}
            jobTitles={jobTitles}
            onSelectCandidate={openCandidate}
            onCandidateUpdated={handleCandidateUpdated}
          />
        )}
          </>
        )}
      </main>
      {/* Candidate profile */}
      <CandidateDetailModal
        key={selectedCandidate?.id}
        initialSlot={plannedSlot}
        jobTitle={
          selectedCandidate ? jobTitles[selectedCandidate.jobId] : undefined
        }
        candidate={selectedCandidate}
        queue={
          selectedCandidate && queueIds.includes(selectedCandidate.id)
            ? queueIds.flatMap((id) => candidates.find((c) => c.id === id) ?? [])
            : undefined
        }
        onSelect={(row) => {
          setPlannedSlot(undefined);
          setSelectedCandidate(row);
        }}
        onClose={() => setSelectedCandidate(null)}
        onCandidateUpdated={handleCandidateUpdated}
        onCandidateDeleted={(id) => {
          candidateRequest.current++;
          setCandidates((current) =>
            current.filter((candidate) => candidate.id !== id),
          );
          setSelectedCandidate(null);
          setLoadingCandidates(false);
          fetchJobs();
        }}
      />

      {/* Create / Edit Job Modal */}
      <JobManageModal
        job={editingJob}
        isOpen={isJobModalOpen}
        onClose={() => {
          setIsJobModalOpen(false);
          setEditingJob(null);
        }}
        onSuccess={(savedJob) => {
          fetchJobs();
          chooseJob(savedJob.id);
        }}
      />
    </div>
  );
}
