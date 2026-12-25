'use client';
import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import type {
  ExamOverview,
  JobTestRow,
  QuestionPage,
  QuestionStatus,
} from '@/types/assessment';
import ExamLink from './ExamLink';
import JobTests from './JobTests';
import QuestionBank from './QuestionBank';
import Results from './Results';
import Todo from './Todo';
import { examPaths, tabOf, type ExamTab } from './routes';
import { primary, secondary } from './shared';

const tabs: [ExamTab, string][] = [
  ['todo', 'Việc cần làm'],
  ['jobs', 'Đề thi theo tin'],
  ['questions', 'Thư viện câu hỏi'],
  ['results', 'Kết quả ứng viên'],
];

export default function ExamAdmin({
  openCandidate,
  profileOpen = false,
}: {
  openCandidate: (id: string) => void;
  /** Read again after HR worked in the profile. */
  profileOpen?: boolean;
}) {
  const tab = tabOf(usePathname());
  const params = useSearchParams();
  const [overview, setOverview] = useState<ExamOverview>();
  const [jobs, setJobs] = useState<JobTestRow[]>();
  const [counts, setCounts] = useState<QuestionPage['counts']>([]);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (profileOpen) return;
    const ctrl = new AbortController();
    const { signal } = ctrl;
    Promise.all([
      api.get<ExamOverview>('/assessment/overview', { signal }),
      api.get<JobTestRow[]>('/assessment/jobs', { signal }),
      api.get<QuestionPage>('/assessment/questions', { signal }),
    ])
      .then(([summary, rows, bank]) => {
        if (signal.aborted) return;
        setOverview(summary.data);
        setJobs(rows.data);
        setCounts(bank.data.counts);
        setError(false);
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      });
    return () => ctrl.abort();
  }, [revision, tab, profileOpen]);
  const changed = () => setRevision((n) => n + 1);
  const status = params?.get('trang-thai') as QuestionStatus | null;
  return (
    <div className="space-y-4">
      <nav aria-label="Quản trị bài thi" className="flex flex-wrap gap-2">
        {tabs.map(([key, label]) => (
          <ExamLink
            key={key}
            href={examPaths[key]}
            aria-current={tab === key ? 'page' : undefined}
            className={tab === key ? primary : secondary}
          >
            {label}
            {overview && ` (${overview.tabs[key]})`}
          </ExamLink>
        ))}
      </nav>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          Không tải được dữ liệu bài thi.{' '}
          <button className="underline" onClick={changed}>
            Thử lại
          </button>
        </p>
      )}
      {!overview && !error && <p role="status">Đang tải…</p>}
      {tab === 'todo' && overview && <Todo overview={overview} />}
      {tab === 'jobs' && jobs && (
        <JobTests
          jobs={jobs}
          counts={counts}
          selected={params?.get('tin') ?? ''}
          onlyShort={params?.get('loc') === 'thieu'}
          changed={changed}
        />
      )}
      {tab === 'questions' && (
        <QuestionBank
          key={params?.toString()}
          jobs={jobs ?? []}
          changed={changed}
          initialStatus={status ?? 'DRAFT'}
          initialSkill={params?.get('ky-nang') ?? ''}
        />
      )}
      {tab === 'results' && (
        <Results
          todo={params?.get('viec') ?? ''}
          group={params?.get('nhom') ?? ''}
          version={revision + (profileOpen ? 0.5 : 0)}
          changed={changed}
          openCandidate={openCandidate}
        />
      )}
    </div>
  );
}
