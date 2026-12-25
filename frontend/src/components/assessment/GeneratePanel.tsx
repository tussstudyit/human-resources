'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { Difficulty, Generation, JobTestRow } from '@/types/assessment';
import { card, field, levels, primary, reason, secondary } from './shared';

const failures: Record<string, string> = {
  AI_UNAVAILABLE:
    'Máy chủ AI không phản hồi. Hãy kiểm tra Ollama rồi thử lại, hoặc tự thêm câu hỏi.',
  AI_MODEL_MISSING:
    'Máy chủ AI chưa cài mô hình đã cấu hình. Bạn vẫn có thể tự thêm câu hỏi.',
};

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
  const [run, setRun] = useState<Generation | null>(null);
  const [error, setError] = useState('');
  const job = jobs.find((j) => j.id === jobId);
  const choices = [
    ...new Set([...(job?.suggestedSkills ?? []), ...(job?.test?.skills ?? [])]),
  ];
  const notify = useRef(changed);
  useEffect(() => {
    notify.current = changed;
  });
  const running = run?.status === 'RUNNING';
  useEffect(() => {
    let live = true;
    const read = () =>
      api
        .get<{ generation: Generation | null }>('/assessment/generation')
        .then(({ data }) => {
          if (!live) return;
          setRun(data.generation);
          if (running && data.generation?.status !== 'RUNNING')
            notify.current();
        })
        .catch(() => {});
    void read();
    if (!running) return () => void (live = false);
    const timer = setInterval(read, 3000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [running]);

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
      const { data } = await api.post<{ generation: Generation }>(
        '/assessment/generation',
        { skills: list, count, difficulty },
      );
      setRun(data.generation);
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
      {run && (
        <div role="status" className="space-y-1 rounded-lg bg-slate-50 p-3">
          <p>
            {running
              ? 'Đang tạo: '
              : run.status === 'STOPPED'
                ? 'Đã dừng: '
                : run.status === 'FAILED'
                  ? 'Bị gián đoạn: '
                  : 'Đã xong: '}
            <b>
              {run.created}/{run.target} câu nháp
            </b>
            , {run.disagreed} câu cần xem kỹ đáp án. Đã loại {run.duplicates}{' '}
            câu trùng và {run.invalid} câu sai định dạng.
          </p>
          <progress
            aria-label="Tiến độ tạo câu hỏi"
            className="block w-full accent-rose-700"
            max={run.target}
            value={run.created}
          />
          {run.fallback && (
            <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
              Máy chủ chưa có mô hình soạn đề nên đang dùng {run.fallback}. Mô
              hình này sai nhiều hơn, hãy kiểm tra kỹ từng đáp án.
            </p>
          )}
          {running && (
            <p>
              Một bộ 40 câu có thể mất khoảng nửa giờ. Bạn có thể rời trang; câu
              xong tới đâu được lưu nháp tới đó.
            </p>
          )}
          {run.errorCode === 'RESTARTED' && (
            <p>
              Máy chủ đã khởi động lại nên việc tạo bị dừng. Các câu đã xong vẫn
              còn trong mục Chờ duyệt.
            </p>
          )}
          {run.status === 'FAILED' && (
            <p className="text-red-700">
              {failures[run.errorCode ?? ''] ?? 'AI gặp lỗi. Hãy thử lại.'}
            </p>
          )}
          {run.status === 'DONE' && run.created < run.target && (
            <p>
              Chưa đủ số câu vì AI trả nhiều câu trùng hoặc lỗi. Hãy chạy thêm
              hoặc tự thêm câu hỏi.
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={primary} disabled={running} onClick={start}>
          {running ? 'Đang tạo…' : 'Tạo bộ câu hỏi'}
        </button>
        {running && (
          <button
            className={secondary}
            onClick={() => void api.post('/assessment/generation/stop')}
          >
            Dừng
          </button>
        )}
      </div>
    </section>
  );
}
