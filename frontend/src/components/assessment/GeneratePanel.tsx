'use client';
import { useState } from 'react';
import type { Difficulty, JobTestRow } from '@/types/assessment';
import { GenerationProgress, useGeneration } from './generation';
import { card, field, levels, primary, reason } from './shared';

export default function GeneratePanel({
  jobs,
  changed,
}: {
  jobs: JobTestRow[];
  changed: () => void;
}) {
  const [jobId, setJobId] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [other, setOther] = useState('');
  const [count, setCount] = useState(40);
  const [difficulty, setDifficulty] = useState<Difficulty | 'MIXED'>('MIXED');
  const { run, running, begin } = useGeneration(changed);
  const [error, setError] = useState('');
  const job = jobs.find((j) => j.id === jobId);
  const choices = [
    ...new Set([...(job?.suggestedSkills ?? []), ...(job?.test?.skills ?? [])]),
  ];
  async function start() {
    const list = [
      ...skills,
      ...other
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ];
    if (!list.length) return setError('Chọn hoặc nhập ít nhất một kỹ năng.');
    setError('');
    try {
      await begin({ skills: list, count, difficulty });
    } catch (e) {
      setError(reason(e, 'Không gọi được AI. Hãy thử lại.'));
    }
  }
  return (
    <section aria-label="AI tạo câu hỏi" className={card}>
      <h3 className="text-base font-bold">AI tạo câu hỏi</h3>
      <p className="text-slate-600">
        AI chạy trên máy chủ nội bộ và có thể ghi sai đáp án. Câu hỏi chỉ vào đề
        sau khi bạn duyệt.
      </p>
      <label className="block space-y-1">
        <span className="font-medium">Theo tin tuyển dụng</span>
        <select
          className={field}
          value={jobId}
          disabled={running}
          onChange={(e) => {
            const next = jobs.find((j) => j.id === e.target.value);
            setJobId(e.target.value);
            setSkills(
              next?.test?.skills.length
                ? next.test.skills
                : (next?.suggestedSkills ?? []),
            );
          }}
        >
          <option value="">Không chọn, tự nhập kỹ năng</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </select>
      </label>
      {choices.length > 0 && (
        <fieldset disabled={running} className="flex flex-wrap gap-3">
          <legend className="mb-1 font-medium">Kỹ năng</legend>
          {choices.map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4"
                checked={skills.includes(s)}
                onChange={(e) =>
                  setSkills((old) =>
                    e.target.checked ? [...old, s] : old.filter((x) => x !== s),
                  )
                }
              />
              {s}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block space-y-1">
          <span className="font-medium">Kỹ năng khác, cách nhau dấu phẩy</span>
          <input
            className={field}
            value={other}
            disabled={running}
            onChange={(e) => setOther(e.target.value)}
          />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Số câu</span>
          <input
            type="number"
            min={1}
            max={60}
            className={field}
            value={count}
            disabled={running}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Độ khó</span>
          <select
            className={field}
            value={difficulty}
            disabled={running}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
          >
            <option value="MIXED">Trộn các mức</option>
            {Object.entries(levels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {run && <GenerationProgress run={run} />}
      <div className="flex flex-wrap gap-2">
        <button className={primary} disabled={running} onClick={start}>
          {running ? 'Đang tạo…' : 'Tạo bộ câu hỏi'}
        </button>
      </div>
    </section>
  );
}
