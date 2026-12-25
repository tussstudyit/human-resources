'use client';
import { useState } from 'react';
import type { JobTestRow, QuestionPage } from '@/types/assessment';
import ExamLink from './ExamLink';
import JobExam from './JobExam';
import { examPaths } from './routes';
import { card, field } from './shared';

export function jobState({ state, missing, test }: JobTestRow) {
  switch (state) {
    case 'NONE':
      return 'Chưa có đề';
    case 'SHORT':
      return `Thiếu ${missing} câu` + (test?.enabled ? ', đang bật' : '');
    case 'READY':
      return 'Đủ câu, chưa bật';
    case 'ACTIVE':
      return 'Đang dùng';
  }
}
const tones = {
  NONE: 'text-slate-600',
  SHORT: 'text-red-700',
  READY: 'text-amber-800',
  ACTIVE: 'text-emerald-800',
};

export default function JobTests({
  jobs,
  counts,
  selected,
  onlyShort,
  changed,
}: {
  jobs: JobTestRow[];
  counts: QuestionPage['counts'];
  /** Job in the address. */
  selected: string;
  onlyShort: boolean;
  changed: () => void;
}) {
  const [query, setQuery] = useState('');
  if (!jobs.length) return <p className={card}>Chưa có tin tuyển dụng nào.</p>;
  const shown = jobs.filter(
    (job) =>
      (!onlyShort || job.state === 'SHORT' || job.id === selected) &&
      job.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const job = jobs.find((j) => j.id === selected) ?? shown[0];
  const link = (id: string) =>
    `${examPaths.jobs}?tin=${id}${onlyShort ? '&loc=thieu' : ''}`;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <section aria-label="Danh sách tin" className={card}>
        <input
          type="search"
          aria-label="Tìm tin tuyển dụng"
          placeholder="Tìm tin"
          className={field}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {onlyShort && (
          <p>
            Đang lọc đề thiếu câu.{' '}
            <ExamLink
              href={examPaths.jobs}
              className="font-semibold text-rose-700 underline"
            >
              Xem tất cả
            </ExamLink>
          </p>
        )}
        <ul className="max-h-56 space-y-1 overflow-y-auto lg:max-h-[70vh]">
          {shown.map((j) => (
            <li key={j.id}>
              <ExamLink
                href={link(j.id)}
                aria-current={j.id === job?.id ? 'true' : undefined}
                className={
                  'block rounded-lg border p-2 ' +
                  (j.id === job?.id
                    ? 'border-rose-700 bg-rose-50'
                    : 'border-transparent hover:bg-slate-50')
                }
              >
                <span className="block font-medium">
                  {j.title}
                  {j.status === 'CLOSED' && ' (đã đóng tuyển)'}
                </span>
                <span className={tones[j.state]}>{jobState(j)}</span>
              </ExamLink>
            </li>
          ))}
        </ul>
        {!shown.length && <p>Không có tin nào phù hợp.</p>}
      </section>
      {job && (
        <JobExam key={job.id} job={job} counts={counts} changed={changed} />
      )}
    </div>
  );
}
