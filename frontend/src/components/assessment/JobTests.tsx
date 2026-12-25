'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { JobTestConfig, JobTestRow } from '@/types/assessment';
import { card, field, primary, reason } from './shared';

const defaults: JobTestConfig = {
  enabled: false,
  questionCount: 20,
  durationMinutes: 30,
  openAfterDays: 1,
  closeAfterDays: 3,
  skills: [],
};
const numbers = [
  ['questionCount', 'Số câu', 5, 60],
  ['durationMinutes', 'Thời gian (phút)', 5, 180],
  ['openAfterDays', 'Mở sau ngày nộp CV (ngày)', 0, 30],
  ['closeAfterDays', 'Đóng cuối ngày thứ', 0, 60],
] as const;

export default function JobTests({
  jobs,
  available,
  changed,
}: {
  jobs: JobTestRow[];
  /** Approved questions per skill. */
  available: Record<string, number>;
  changed: () => void;
}) {
  if (!jobs.length) return <p className={card}>Chưa có tin tuyển dụng nào.</p>;
  return (
    <ul className="space-y-4">
      {jobs.map((job) => (
        <li key={job.id}>
          <JobForm job={job} available={available} changed={changed} />
        </li>
      ))}
    </ul>
  );
}

function JobForm({
  job,
  available,
  changed,
}: {
  job: JobTestRow;
  available: Record<string, number>;
  changed: () => void;
}) {
  const [draft, setDraft] = useState<JobTestConfig>(() => {
    const {
      enabled,
      questionCount,
      durationMinutes,
      openAfterDays,
      closeAfterDays,
      skills,
    } = job.test ?? { ...defaults, skills: job.suggestedSkills };
    return {
      enabled,
      questionCount,
      durationMinutes,
      openAfterDays,
      closeAfterDays,
      skills,
    };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const change = (next: Partial<JobTestConfig>) => {
    setMessage('');
    setDraft((old) => ({ ...old, ...next }));
  };
  const choices = [
    ...new Set([
      ...job.suggestedSkills,
      ...draft.skills,
      ...Object.keys(available),
    ]),
  ];
  const approved = draft.skills.reduce((n, s) => n + (available[s] ?? 0), 0);
  async function save() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.put('/assessment/jobs/' + job.id + '/test', draft);
      setMessage(
        draft.enabled
          ? 'Đã bật bài thi cho người nộp CV từ bây giờ.'
          : 'Đã lưu. Bài thi đang tắt.',
      );
      changed();
    } catch (e) {
      setError(reason(e, 'Không lưu được. Hãy thử lại.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      aria-label={'Bài thi cho ' + job.title}
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">
          {job.title}
          {job.status === 'CLOSED' && ' (đã đóng tuyển)'}
        </h3>
        <label className="flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            className="size-4"
            checked={draft.enabled}
            onChange={(e) => change({ enabled: e.target.checked })}
          />
          Bật bài thi
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {numbers.map(([key, label, min, max]) => (
          <label key={key} className="block space-y-1">
            <span>{label}</span>
            <input
              type="number"
              className={field}
              min={min}
              max={max}
              required
              value={draft[key]}
              onChange={(e) => change({ [key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
        <legend className="mb-1">Kỹ năng trong đề (số câu đã duyệt)</legend>
        {choices.map((s) => (
          <label key={s} className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4"
              checked={draft.skills.includes(s)}
              onChange={(e) =>
                change({
                  skills: e.target.checked
                    ? [...draft.skills, s]
                    : draft.skills.filter((x) => x !== s),
                })
              }
            />
            {s} ({available[s] ?? 0})
          </label>
        ))}
        {!choices.length && <p>Hãy thêm câu hỏi để có kỹ năng chọn.</p>}
      </fieldset>
      {approved < draft.questionCount ? (
        <p className="text-red-700">
          Mới có {approved}/{draft.questionCount} câu đã duyệt.{' '}
          {job.test?.enabled
            ? 'Ứng viên chưa vào thi được cho tới khi đủ câu.'
            : 'Cần đủ câu mới bật được bài thi.'}
        </p>
      ) : (
        approved < draft.questionCount * 2 && (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
            Có {approved} câu đã duyệt. Nên có ít nhất {draft.questionCount * 2}{' '}
            câu để các ứng viên ít bị trùng đề.
          </p>
        )
      )}
      <p className="text-slate-600">
        Ngày tính theo giờ Việt Nam. Ví dụ mở sau 1 ngày, đóng ngày thứ 3: nộp
        CV ngày 25 thì được thi từ 00:00 ngày 26 đến hết ngày 28.
      </p>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-emerald-800">
          {message}
        </p>
      )}
      <button className={primary} disabled={busy}>
        {busy ? 'Đang lưu…' : 'Lưu cấu hình'}
      </button>
    </form>
  );
}
