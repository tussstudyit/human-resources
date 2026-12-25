'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { getEvaluationHistory } from '@/lib/api/recruitment';
import { button, percent, type Stats } from '../vision';

type Check = {
  id: string;
  createdAt: string;
  metrics: Stats & { duration: number };
};
export function questions(text: string) {
  // The assistant must cite its sources, so answers may end in "[Nguồn: KB-…]".
  const list = text
    .replace(/\s*[[(](?:Nguồn:\s*)?KB-[^\])]*[\])]/gi, '')
    .replace(/\*\*|__/g, '')
    .split(/\n|(?<=\?)\s+(?=\d+[.)]\s)/)
    .map((s) =>
      s
        .replace(/^\s*(?:[-*•]|(?:Câu(?: hỏi)?\s*)?\d+\s*[.):])\s*/i, '')
        .replace(/["”'.\s]+$/, '')
        .replace(/^["“'\s]+/, ''),
    )
    .filter((s) => s.endsWith('?') && s.length > 10);
  return [...new Set(list)].slice(0, 5);
}
export default function InterviewReview({ id }: { id: string }) {
  const path = '/recruitment/candidates/' + id + '/vision-checks';
  const [checks, setChecks] = useState<Check[]>();
  const [index, select] = useState(0);
  const [revision, reload] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [items, setItems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    api
      .get<Check[]>(path, { signal: ctrl.signal })
      .then((r) => {
        if (!ctrl.signal.aborted) setChecks(r.data);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError('Không tải được báo cáo camera.');
      });
    return () => ctrl.abort();
  }, [path, revision]);
  async function ask() {
    setBusy(true);
    setMessage('');
    setItems([]);
    try {
      const report = (await getEvaluationHistory(id))[0]?.report;
      const focus = [
        ...(report?.missingRequirements || []),
        ...(report?.interviewFocusPoints || []),
      ].slice(0, 6);
      if (!focus.length) {
        setMessage(
          'Chưa có mục thiếu bằng chứng hoặc trọng tâm phỏng vấn trong kết quả chấm CV.',
        );
        return;
      }
      const res = await api.post(
        '/ai/chat',
        {
          question:
            'Hãy viết 4 câu hỏi phỏng vấn cụ thể bằng tiếng Việt để làm rõ các yêu cầu chưa đủ bằng chứng trong CV. Mỗi dòng một câu có dấu hỏi, không đưa đáp án. Dữ liệu tham khảo: ' +
            JSON.stringify(focus).slice(0, 1200),
        },
        { timeout: 60000 },
      );
      const result = questions(res.data.answer);
      if (result.length < 3) {
        setMessage(
          'Chưa nhận đủ 3 câu hỏi từ trợ lý nội bộ. Hãy kiểm tra Ollama và thử lại.',
        );
        return;
      }
      setItems(result);
    } catch {
      setMessage('Không lấy được gợi ý. Hãy kiểm tra kết nối và thử lại.');
    } finally {
      setBusy(false);
    }
  }
  const check = checks?.[index],
    m = check?.metrics;
  return (
    <section className="rounded-xl border border-slate-200 p-4 space-y-3 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-bold text-slate-900">Video giới thiệu</h3>
        <button
          className="font-semibold text-rose-700"
          onClick={() => {
            select(0);
            setChecks(undefined);
            setError('');
            reload((x) => x + 1);
          }}
        >
          Làm mới
        </button>
      </div>
      {error ||
        (!checks
          ? 'Đang tải…'
          : !checks.length
            ? 'Ứng viên chưa gửi video.'
            : null)}
      {checks && checks.length > 1 && (
        <select
          className="max-w-full rounded-lg border p-2"
          aria-label="Bản quay"
          value={index}
          onChange={(e) => select(Number(e.target.value))}
        >
          {checks.map((c, i) => (
            <option key={c.id} value={i}>
              {new Date(c.createdAt).toLocaleString('vi-VN')}
            </option>
          ))}
        </select>
      )}
      {check && m && (
        <>
          <Media key={check.id} path={path + '/' + check.id} />
          <p>
            {m.duration} giây · Đầu phiên có một mặt, đủ sáng và đã chớp mắt.
          </p>
          <p>
            Nhìn về camera <b>{percent(m.forward, m.samples)}</b> · Khung ổn
            định <b>{percent(m.stable, m.samples)}</b>
          </p>
          <p>
            Trong {m.samples} mẫu có {m.absent} mẫu vắng mặt và {m.multiple} mẫu
            nhiều người.
          </p>
          <p className="text-xs text-slate-600">
            Ước tính từ trình duyệt ứng viên. Không xác nhận danh tính, năng lực
            hay hành vi gian lận. Không cộng vào điểm CV.
          </p>
        </>
      )}
      <button className={button} disabled={busy} onClick={ask}>
        {busy ? 'Đang tạo câu hỏi…' : 'Gợi ý câu hỏi từ CV'}
      </button>
      {message && <p role="status">{message}</p>}
      {!!items.length && (
        <ol className="list-decimal space-y-2 pl-5">
          {items.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ol>
      )}
    </section>
  );
}
export function Media({ path }: { path: string }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    let made: string[] = [];
    Promise.all(
      ['portrait', 'video'].map((kind) =>
        api.get<Blob>(path + '/' + kind, {
          responseType: 'blob',
          signal: ctrl.signal,
        }),
      ),
    )
      .then((results) => {
        if (ctrl.signal.aborted) return;
        made = results.map((r) => URL.createObjectURL(r.data));
        setUrls(made);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => {
      ctrl.abort();
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [path]);
  return failed ? (
    <p role="alert">Không mở được tệp. Hãy làm mới.</p>
  ) : urls.length ? (
    <video
      src={urls[1]}
      poster={urls[0]}
      controls
      playsInline
      onError={() => setFailed(true)}
      className="w-full max-h-72 rounded-xl bg-black"
    />
  ) : (
    <p>Đang tải video…</p>
  );
}
