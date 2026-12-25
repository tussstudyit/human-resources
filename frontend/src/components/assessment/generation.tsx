'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { Difficulty, Generation, Stock } from '@/types/assessment';
import { secondary } from './shared';

const failures: Record<string, string> = {
  AI_UNAVAILABLE:
    'Máy chủ AI không phản hồi. Hãy kiểm tra Ollama rồi thử lại, hoặc tự thêm câu hỏi.',
  AI_MODEL_MISSING:
    'Máy chủ AI chưa cài mô hình đã cấu hình. Bạn vẫn có thể tự thêm câu hỏi.',
};

/** The one drafting run of the server; it goes on when HR leaves the page. */
export function useGeneration(changed: () => void) {
  const [run, setRun] = useState<Generation | null>(null);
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

  async function begin(body: {
    skills: string[];
    count: number;
    difficulty: Difficulty | 'MIXED';
    levels?: Stock;
  }) {
    const { data } = await api.post<{ generation: Generation }>(
      '/assessment/generation',
      body,
    );
    setRun(data.generation);
  }
  return { run, running, begin };
}

export function GenerationProgress({ run }: { run: Generation }) {
  const running = run.status === 'RUNNING';
  return (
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
        , {run.disagreed} câu cần xem kỹ đáp án. Đã loại {run.duplicates} câu
        trùng và {run.invalid} câu sai định dạng.
      </p>
      <progress
        aria-label="Tiến độ tạo câu hỏi"
        className="block w-full accent-rose-700"
        max={run.target}
        value={run.created}
      />
      {running && (
        <button
          type="button"
          className={secondary}
          onClick={() => void api.post('/assessment/generation/stop')}
        >
          Dừng
        </button>
      )}
      {run.fallback && (
        <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
          Máy chủ chưa có mô hình soạn đề nên đang dùng {run.fallback}. Mô hình
          này sai nhiều hơn, hãy kiểm tra kỹ từng đáp án.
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
          Máy chủ đã khởi động lại nên việc tạo bị dừng. Các câu đã xong vẫn còn
          trong mục Chờ duyệt.
        </p>
      )}
      {run.status === 'FAILED' && (
        <p className="text-red-700">
          {failures[run.errorCode ?? ''] ?? 'AI gặp lỗi. Hãy thử lại.'}
        </p>
      )}
      {run.status === 'DONE' && run.created < run.target && (
        <p>
          Chưa đủ số câu vì AI trả nhiều câu trùng hoặc lỗi. Hãy chạy thêm hoặc
          tự thêm câu hỏi.
        </p>
      )}
    </div>
  );
}
