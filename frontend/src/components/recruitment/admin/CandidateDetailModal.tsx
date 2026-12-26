'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Mail,
  Phone,
  RotateCw,
  X,
} from 'lucide-react';
import AttemptReview from '@/components/assessment/AttemptReview';
import { SkillScores } from '@/components/assessment/TestActions';
import { reason } from '@/components/assessment/shared';
import { api } from '@/lib/api';
import {
  archiveCandidateTalentPool,
  deleteCandidate,
  fetchCandidateCvBlob,
  getEvaluationHistory,
  getJobCandidates,
  reEvaluateCandidate,
  rejectCandidate,
} from '@/lib/api/recruitment';
import { useAuthStore } from '@/store/useAuthStore';
import { useToastStore } from '@/store/useToastStore';
import type { ExamResult } from '@/types/assessment';
import type { Candidate, EvaluationHistory } from '@/types/recruitment';
import EvaluationPanel from './EvaluationPanel';
import NextStep from './NextStep';
import { CvExtras, CvTab, HistoryTab, OverviewTab } from './ProfileTabs';
import { situation, turnDownBlock, type Situation } from './profileState';
import { profile, stage, stages } from './stage';

interface Props {
  jobTitle?: string;
  initialSlot?: string;
  candidate: Candidate | null;
  /** The list this profile was opened from. */
  queue?: Candidate[];
  onSelect?: (candidate: Candidate) => void;
  onClose: () => void;
  onCandidateUpdated?: (updated: Candidate) => void;
  onCandidateDeleted?: (id: string) => void;
}
const tabs = {
  overview: 'Tổng quan',
  test: 'Bài thi',
  cv: 'CV',
  report: 'Đánh giá CV',
  history: 'Lịch sử',
} as const;
type Tab = keyof typeof tabs;

const todos = {
  REVIEW: ['Cần xem cảnh báo', 'amber'],
  INTERVIEW: ['Chờ hẹn phỏng vấn', 'green'],
  CONFIRM: ['Dưới điểm đạt', 'red'],
} as const;
function label(row: Candidate, test?: ExamResult) {
  return test?.todo ? todos[test.todo] : stages[stage(row)];
}

function Steps({
  candidate,
  test,
  state,
}: {
  candidate: Candidate;
  test?: ExamResult;
  state: Situation;
}) {
  const scored = candidate.aiStatus !== 'PENDING';
  const failed = scored && candidate.matchScore == null;
  const met = state === 'upcoming' || state === 'held';
  const submitted = test?.state === 'SUBMITTED';
  const steps: [string, 'ok' | 'now' | 'bad' | ''][] = [
    ['Nộp CV', 'ok'],
    [
      failed ? 'Chấm CV lỗi' : 'Chấm CV',
      failed ? 'bad' : scored ? 'ok' : 'now',
    ],
    ...(test
      ? [
          ['Bài thi', submitted ? 'ok' : scored ? 'now' : ''] as [
            string,
            'ok' | 'now' | '',
          ],
        ]
      : []),
    [
      'HR quyết định',
      met || state === 'closed'
        ? 'ok'
        : scored && (!test || submitted)
          ? 'now'
          : '',
    ],
    ['Phỏng vấn', state === 'held' ? 'ok' : met ? 'now' : ''],
  ];
  return (
    <ol className="uc-steps" aria-label="Tiến trình tuyển dụng">
      {steps.map(([name, mark]) => (
        <li
          key={name}
          data-mark={mark}
          aria-current={mark === 'now' ? 'step' : undefined}
        >
          {name}
        </li>
      ))}
    </ol>
  );
}

export default function CandidateDetailModal(props: Props) {
  // Another candidate starts with a fresh profile, on the first tab.
  return props.candidate ? (
    <Profile key={props.candidate.id} {...props} candidate={props.candidate} />
  ) : null;
}

function Profile({
  jobTitle,
  initialSlot,
  candidate,
  queue = [],
  onSelect,
  onClose,
  onCandidateUpdated,
  onCandidateDeleted,
}: Props & { candidate: Candidate }) {
  const { showToast } = useToastStore();
  const role = useAuthStore((s) => s.user?.role);
  const canAct = role === 'HR' || role === 'MANAGER';
  const [tab, setTab] = useState<Tab>('overview');
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState('');
  const [history, setHistory] = useState<EvaluationHistory[]>([]);
  const [tests, setTests] = useState<ExamResult[]>();
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const updatedRef = useRef(onCandidateUpdated);
  const dialogRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    updatedRef.current = onCandidateUpdated;
  });

  const { id, jobId, updatedAt, aiStatus } = candidate;
  useEffect(() => {
    let active = true;
    Promise.all([
      getEvaluationHistory(id),
      canAct
        ? api.get<ExamResult[]>('/assessment/results').then((r) => r.data)
        : [],
    ])
      .then(([runs, results]) => {
        if (!active) return;
        setHistory(runs ?? []);
        setTests(results ?? []);
        setError('');
        setLoaded(true);
      })
      .catch((e) => {
        if (active) setError(reason(e, 'Không tải được tình trạng hồ sơ.'));
      });
    return () => {
      active = false;
    };
  }, [id, updatedAt, aiStatus, canAct, version]);

  /** Reads everything again after something changed. */
  const refresh = useCallback(async () => {
    setVersion((n) => n + 1);
    try {
      const row = (await getJobCandidates(jobId))?.find((c) => c.id === id);
      if (row) updatedRef.current?.(row);
    } catch {
      /* The list behind the profile refreshes by itself as well. */
    }
  }, [id, jobId]);

  const test = tests?.find((r) => r.candidateId === id);
  const run = history[0];
  const state = situation(candidate, test, run);
  // A mail takes a while in the workflow: look again for about a minute.
  useEffect(() => {
    if (state !== 'sending') return;
    let count = 0;
    const timer = setInterval(() => {
      if (++count > 24) clearInterval(timer);
      else void refresh();
    }, 2500);
    return () => clearInterval(timer);
  }, [state, refresh]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    currentRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),summary,iframe,[tabindex="0"]',
        ) || [],
      ).filter((element) => element.getClientRects().length > 0);
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      if (event.shiftKey && (at === first || at === dialogRef.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && at === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', trapFocus);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', trapFocus);
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (menu) setMenu(false);
      else onClose();
    };
    const onPress = (e: MouseEvent) => {
      if (menu && !menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPress);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPress);
    };
  }, [menu, onClose]);

  /** Runs one request at a time and says why it failed. */
  async function perform(name: string, failed: string, task: () => Promise<void>) {
    setMenu(false);
    setBusy(name);
    try {
      await task();
    } catch (e) {
      showToast({
        type: 'error',
        title: failed,
        message:
          reason(e, '') || (e instanceof Error && e.message) || 'Vui lòng thử lại.',
      });
    } finally {
      setBusy('');
    }
  }
  const rescore = () =>
    perform('score', 'Chưa chấm lại được', async () => {
      const result = await reEvaluateCandidate(id);
      showToast({
        type: 'success',
        title: 'Đã gửi yêu cầu chấm lại',
        message: result.message,
      });
      onCandidateUpdated?.({
        ...candidate,
        aiStatus: 'PENDING',
        matchScore: null,
        parsedSkillsJson: {
          ...profile(candidate),
          evaluation: {
            id: '',
            status: 'PENDING',
            approvalStatus: 'PENDING_HR',
          },
        },
      });
    });
  const reject = () => {
    if (
      !window.confirm(
        `Gửi thư từ chối tới ${candidate.email} cho hồ sơ ${candidate.name}?\nThư đã gửi thì không thu hồi được. Hồ sơ chuyển sang Đã từ chối sau khi thư gửi thành công.`,
      )
    )
      return;
    void perform('reject', 'Chưa gửi được thư từ chối', async () => {
      const result = await rejectCandidate(id);
      if (!result.success) throw new Error(result.message);
      showToast({ type: 'info', title: 'Đã tiếp nhận yêu cầu từ chối' });
      await refresh();
    });
  };
  const keep = () => {
    if (
      !window.confirm(
        `Lưu ${candidate.name} vào kho nhân tài và gửi email đến ${candidate.email} thông báo không tiếp tục tuyển cho vị trí hiện tại?`,
      )
    )
      return;
    void perform('keep', 'Chưa lưu được kho nhân tài', async () => {
      const result = await archiveCandidateTalentPool(id);
      if (!result.success) throw new Error(result.message);
      showToast({ type: 'success', title: 'Đã tiếp nhận yêu cầu lưu kho' });
      await refresh();
    });
  };
  const remove = () => {
    if (
      !window.confirm(
        `Xóa hồ sơ của ${candidate.name}?\nThông tin ứng viên, CV và lịch sử đánh giá sẽ bị xóa khỏi hệ thống và không thể khôi phục tại đây. Lịch Google Calendar và email đã gửi không được thu hồi.`,
      )
    )
      return;
    void perform('delete', 'Không xóa được hồ sơ', async () => {
      const result = await deleteCandidate(id);
      onCandidateDeleted?.(id);
      onClose();
      showToast({
        type: result.fileCleanupPending ? 'warning' : 'success',
        title: 'Đã xóa hồ sơ',
        message: result.fileCleanupPending
          ? 'Hồ sơ đã được xóa. Quản trị viên cần kiểm tra việc dọn tệp CV.'
          : 'Đã xóa thông tin ứng viên, CV và lịch sử đánh giá.',
      });
    });
  };
  // Saved from memory: there is no plain link to the file, only the request
  // that carries the login.
  const download = () =>
    perform('download', 'Chưa tải được CV', async () => {
      const url = URL.createObjectURL(await fetchCandidateCvBlob(id));
      const a = document.createElement('a');
      a.href = url;
      const safeName = candidate.name
        .normalize('NFC')
        .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '_')
        .slice(0, 80);
      a.download = 'CV_' + (safeName || 'ung_vien') + '.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });

  const pending = aiStatus === 'PENDING';
  const working =
    !!busy || pending || state === 'sending' || (canAct && !loaded);
  const canRescore =
    canAct && !busy && state !== 'sending' && state !== 'closed';
  const keepBlock = loaded
    ? turnDownBlock(state, candidate, test)
    : 'Đang tải tình trạng hồ sơ.';
  const place = queue.findIndex((c) => c.id === id);
  const before = place > 0 ? queue[place - 1] : undefined;
  const after = place >= 0 ? queue[place + 1] : undefined;
  const [status, color] = label(candidate, test);

  return (
    <div className="uc-modal uc-file">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="candidate-details-title"
        tabIndex={-1}
        className="uc-file-box"
        data-queue={queue.length > 1}
      >
        {queue.length > 1 && (
          <nav className="uc-queue" aria-label="Danh sách đang xem">
            <strong>
              Đang xem {place + 1}/{queue.length}
            </strong>
            {queue.map((row) => {
              const [text, tone] = label(
                row,
                tests?.find((r) => r.candidateId === row.id),
              );
              return (
                <button
                  key={row.id}
                  ref={row.id === id ? currentRef : undefined}
                  aria-current={row.id === id ? 'true' : undefined}
                  onClick={() => row.id !== id && onSelect?.(row)}
                >
                  <b>{row.name}</b>
                  <span data-color={tone}>{text}</span>
                </button>
              );
            })}
          </nav>
        )}
        <div className="uc-file-main">
          <header className="uc-file-top">
            <div>
              <h2 id="candidate-details-title">
                {candidate.name}{' '}
                <span className="uc-status" data-color={color}>
                  {status}
                </span>
              </h2>
              <p>
                {jobTitle && <span>{jobTitle}</span>}
                <a href={'mailto:' + candidate.email}>
                  <Mail size={14} aria-hidden /> {candidate.email}
                </a>
                {candidate.phone && (
                  <span>
                    <Phone size={14} aria-hidden /> {candidate.phone}
                  </span>
                )}
                {candidate.experienceYears != null && (
                  <span>{candidate.experienceYears} năm kinh nghiệm</span>
                )}
              </p>
            </div>
            <div className="uc-file-tools" ref={menuRef}>
              {queue.length > 1 && (
                <>
                  <button
                    className="uc-btn"
                    aria-label="Ứng viên trước"
                    disabled={!before}
                    onClick={() => before && onSelect?.(before)}
                  >
                    <ChevronLeft size={18} aria-hidden />
                  </button>
                  <button
                    className="uc-btn"
                    aria-label="Ứng viên sau"
                    disabled={!after}
                    onClick={() => after && onSelect?.(after)}
                  >
                    <ChevronRight size={18} aria-hidden />
                  </button>
                </>
              )}
              {canAct && (
                <button
                  className="uc-btn uc-btn-label"
                  disabled={!canRescore}
                  title="Chạy lại AI chấm điểm CV này"
                  onClick={() => void rescore()}
                >
                  <RotateCw
                    size={15}
                    aria-hidden
                    className={busy === 'score' ? 'animate-spin' : undefined}
                  />
                  {busy === 'score' ? 'Đang gửi…' : 'Chấm lại CV'}
                </button>
              )}
              <button
                className="uc-btn"
                aria-label="Thao tác khác"
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
              >
                <Ellipsis size={18} aria-hidden />
              </button>
              <button
                className="uc-btn"
                aria-label="Đóng hồ sơ"
                title="Đóng (Esc)"
                onClick={onClose}
              >
                <X size={18} aria-hidden />
              </button>
              {menu && (
                <div className="uc-file-menu">
                  {candidate.cvUrl && (
                    <button disabled={!!busy} onClick={() => void download()}>
                      Tải CV
                    </button>
                  )}
                  {canAct && (
                    <>
                      <button disabled={working || !!keepBlock} onClick={keep}>
                        Lưu kho nhân tài và gửi thư
                        {keepBlock && <small>{keepBlock}</small>}
                      </button>
                      <button
                        className="uc-danger"
                        disabled={!!busy || pending || state === 'sending'}
                        onClick={remove}
                      >
                        Xóa hồ sơ
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </header>
          <Steps candidate={candidate} test={test} state={state} />
          <div className="uc-file-body">
            <div className="uc-file-content">
              <div className="uc-tabs">
                {(Object.keys(tabs) as Tab[])
                  .filter((key) => canAct || key !== 'test')
                  .map((key) => (
                    <button
                      key={key}
                      aria-pressed={tab === key}
                      onClick={() => setTab(key)}
                    >
                      {tabs[key]}
                    </button>
                  ))}
              </div>
              <div className="uc-file-tab" data-tab={tab}>
                {tab === 'overview' && (
                  <OverviewTab
                    candidate={candidate}
                    test={test}
                    run={run}
                    busy={working || !canAct}
                    onTest={() => setTab('test')}
                    onRescore={() => void rescore()}
                  />
                )}
                {tab === 'test' && (
                  <>
                    {!!test?.skillScores.length && (
                      <section>
                        <h4>Điểm theo kỹ năng</h4>
                        <SkillScores result={test} />
                      </section>
                    )}
                    <AttemptReview
                      candidateId={id}
                      version={version}
                      onChanged={() => void refresh()}
                    />
                  </>
                )}
                {tab === 'cv' && <CvTab id={id} />}
                {tab === 'report' && (
                  <>
                    <EvaluationPanel
                      candidate={candidate}
                      refreshKey={version}
                      onApproved={() => void refresh()}
                    />
                    <CvExtras candidate={candidate} />
                  </>
                )}
                {tab === 'history' && (
                  <HistoryTab
                    candidate={candidate}
                    test={test}
                    history={history}
                  />
                )}
              </div>
            </div>
            {!canAct ? (
              <aside className="uc-next" aria-label="Việc cần làm">
                <h3>Chỉ xem</h3>
                <p>Cần tài khoản HR hoặc quản lý để xử lý hồ sơ này.</p>
              </aside>
            ) : error ? (
              <aside className="uc-next" aria-label="Việc cần làm">
                <p role="alert">{error}</p>
                <button className="uc-btn" onClick={() => void refresh()}>
                  Tải lại
                </button>
              </aside>
            ) : !loaded ? (
              <aside className="uc-next" aria-label="Việc cần làm">
                <p role="status">Đang tải tình trạng hồ sơ…</p>
              </aside>
            ) : (
              <NextStep
                candidate={candidate}
                state={state}
                test={test}
                run={run}
                isHr={role === 'HR'}
                busy={working}
                slot={initialSlot}
                changed={() => void refresh()}
                onReject={reject}
                onRescore={() => void rescore()}
                onEvidence={() => setTab('report')}
                onNext={after && onSelect ? () => onSelect(after) : undefined}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
