'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { JobTestRow, QuestionPage } from '@/types/assessment';
import JobTests from './JobTests';
import QuestionBank from './QuestionBank';
import { primary, secondary } from './shared';

export default function AssessmentAdmin() {
  const [tab, setTab] = useState<'bank' | 'jobs'>('bank');
  const [jobs, setJobs] = useState<JobTestRow[]>();
  const [available, setAvailable] = useState<Record<string, number>>({});
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    Promise.all([
      api.get<JobTestRow[]>('/assessment/jobs', { signal: ctrl.signal }),
      api.get<QuestionPage>('/assessment/questions', {
        params: { status: 'APPROVED' },
        signal: ctrl.signal,
      }),
    ])
      .then(([rows, bank]) => {
        if (ctrl.signal.aborted) return;
        setJobs(rows.data);
        setAvailable(
          Object.fromEntries(
            bank.data.counts
              .filter((c) => c.status === 'APPROVED')
              .map((c) => [c.skill, c.count]),
          ),
        );
        setError(false);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError(true);
      });
    return () => ctrl.abort();
  }, [revision]);
  const changed = () => setRevision((n) => n + 1);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['bank', 'Ngân hàng câu hỏi'],
            ['jobs', 'Đề thi theo vị trí'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            className={tab === key ? primary : secondary}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          Không tải được cấu hình bài thi.{' '}
          <button className="underline" onClick={changed}>
            Thử lại
          </button>
        </p>
      )}
      {tab === 'bank' ? (
        <QuestionBank jobs={jobs ?? []} changed={changed} />
      ) : (
        jobs && <JobTests jobs={jobs} available={available} changed={changed} />
      )}
    </div>
  );
}
