'use client';
import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { api } from '@/lib/api';
import type { InterviewAnswer, InterviewSession } from '@/types/recruitment';
import { button, percent } from '../vision';
import { Media } from './InterviewReview';

const MAX_QUESTIONS = 5;
const failures: Record<string, string> = {
  NO_FOCUS:
    'AI chưa tạo được câu hỏi vì kết quả chấm CV mới nhất không có mục thiếu bằng chứng hoặc trọng tâm phỏng vấn. Hãy tự nhập câu hỏi.',
  AI_UNAVAILABLE:
    'AI không tạo được câu hỏi vì máy chủ AI không phản hồi. Hãy tự nhập câu hỏi.',
  AI_MODEL_MISSING:
    'AI không tạo được câu hỏi vì máy chủ AI chưa cài mô hình đã cấu hình. Hãy tự nhập câu hỏi.',
  AI_OUTPUT_INVALID:
    'AI không tạo được câu hỏi hợp lệ. Hãy tự nhập câu hỏi.',
};
const secondary =
  'rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const field = 'w-full rounded-lg border border-slate-300 bg-white p-2';

const showTime = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
// Deadlines are typed and shown in Vietnam time, whatever the browser is set to.
const toInput = (iso?: string | null) =>
  iso
    ? new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 16)
    : '';
function reason(error: unknown, fallback: string) {
  const message = isAxiosError(error) ? error.response?.data?.message : null;
  return typeof message === 'string' ? message : fallback;
}

export default function InterviewPlan({ id }: { id: string }) {
  const path = '/recruitment/candidates/' + id + '/interviews';
  const [sessions, setSessions] = useState<InterviewSession[]>();
  const [now, setNow] = useState(0);
  const [revision, reload] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    api
      .get<InterviewSession[]>(path, { signal: ctrl.signal })
      .then((r) => {
        if (ctrl.signal.aborted) return;
        setNow(Date.now());
        setSessions(r.data);
        setError('');
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          setError('Không tải được buổi phỏng vấn. Hãy thử lại.');
      });
    return () => ctrl.abort();
  }, [path, revision]);

  async function create() {
    setBusy(true);
    setError('');
    try {
      // Drafting with a local model can take over a minute.
      const { data } = await api.post<InterviewSession>(path, undefined, {
        timeout: 180000,
      });
      setSessions((old) => [data, ...(old || [])]);
    } catch (e) {
      setError(reason(e, 'Không tạo được buổi phỏng vấn. Hãy thử lại.'));
    } finally {
      setBusy(false);
    }
  }
  function replace(next: InterviewSession) {
    setSessions((old) => old?.map((s) => (s.id === next.id ? next : s)));
  }

  const expired = (s: InterviewSession) =>
    s.status === 'APPROVED' && !!s.deadline && Date.parse(s.deadline) <= now;
  const open = sessions?.find(
    (s) => s.status === 'DRAFT' || (s.status === 'APPROVED' && !expired(s)),
  );
  const submitted = sessions?.filter((s) => s.status === 'SUBMITTED') || [];
  const past =
    sessions?.filter((s) => s !== open && s.status !== 'SUBMITTED') || [];
  async function cancel(session: InterviewSession) {
    const answered = session.questions.some((q) => q.answers?.length);
    if (
      !window.confirm(
        'Hủy buổi phỏng vấn này?\nỨng viên sẽ không trả lời tiếp được.' +
          (answered ? ' Các video đã gửi vẫn được giữ lại.' : ''),
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post<InterviewSession>(
        '/recruitment/interviews/' + session.id + '/cancel',
      );
      replace(data);
    } catch (e) {
      setError(reason(e, 'Không hủy được buổi phỏng vấn. Hãy thử lại.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Phỏng vấn video"
      className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm"
    >
      <h3 className="font-bold text-slate-900">Phỏng vấn video</h3>
      {error && (
        <p role="alert" className="text-red-700">
          {error}{' '}
          <button className="underline" onClick={() => reload((x) => x + 1)}>
            Tải lại
          </button>
        </p>
      )}
      {!sessions && !error && <p>Đang tải…</p>}
      {open?.status === 'DRAFT' && (
        <Draft key={open.id} session={open} saved={replace} />
      )}
      {open && open.status !== 'DRAFT' && <Locked session={open} />}
      {open && (
        <button
          className="font-semibold text-red-700 disabled:opacity-50"
          disabled={busy}
          onClick={() => void cancel(open)}
        >
          Hủy buổi phỏng vấn này
        </button>
      )}
      {submitted.map((s) => (
        <Locked key={s.id} session={s} />
      ))}
      {sessions && !open && (
        <>
          <p>
            Tạo buổi phỏng vấn để AI soạn nháp 3 câu hỏi từ kết quả chấm CV. Bạn
            sửa và duyệt trước khi ứng viên nhận được.
          </p>
          <button className={button} disabled={busy} onClick={create}>
            {busy ? 'AI đang soạn câu hỏi, có thể mất 1–2 phút…' : 'Tạo buổi phỏng vấn'}
          </button>
        </>
      )}
      {past.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">
            Buổi trước đây ({past.length})
          </summary>
          <div className="mt-3 space-y-4">
            {past.map((s) => (
              <Locked key={s.id} session={s} expired={expired(s)} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function Locked({
  session,
  expired = false,
}: {
  session: InterviewSession;
  expired?: boolean;
}) {
  const sent = session.questions.filter((q) => q.answers?.length).length;
  const closed = expired || session.status === 'CANCELLED';
  return (
    <div className="space-y-2">
      <p className={closed ? 'text-slate-600' : 'text-emerald-800'}>
        {session.status === 'CANCELLED'
          ? 'Đã hủy'
          : session.status === 'SUBMITTED'
            ? 'Ứng viên đã nộp đủ'
            : expired
              ? 'Đã hết hạn nộp'
              : 'Đã duyệt, câu hỏi đã khóa'}
        {session.submittedAt
          ? ' lúc ' + showTime(session.submittedAt)
          : session.deadline && ' · Hạn nộp ' + showTime(session.deadline)}
        {` · Đã gửi ${sent}/${session.questions.length} câu`}
      </p>
      {session.alternative && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-950">
          Ứng viên không dùng được camera hoặc mic và muốn{' '}
          {session.alternative === 'TEXT'
            ? 'trả lời bằng văn bản'
            : 'phỏng vấn trực tiếp'}
          . Hãy liên hệ để sắp xếp; hệ thống chưa gửi thư.
          {session.alternativeNote && (
            <span className="mt-1 block whitespace-pre-wrap">
              Ghi chú: {session.alternativeNote}
            </span>
          )}
        </p>
      )}
      <ol className="list-decimal space-y-3 pl-5">
        {session.questions.map((q) => (
          <li key={q.id}>
            <p className="font-medium">{q.text}</p>
            <p className="text-xs text-slate-600">
              Chuẩn bị {q.prepSeconds} giây · Trả lời tối đa {q.maxSeconds} giây
              · Quay tối đa {q.maxTakes} lần
            </p>
            <p className="mt-1 text-xs">Ý cần có (chỉ HR và quản lý thấy):</p>
            <ul className="list-disc pl-5 text-xs">
              {q.expectedPoints.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            {q.answers?.map((a) => (
              <Answer
                key={a.id}
                answer={a}
                path={
                  '/recruitment/interviews/' + session.id + '/answers/' + a.id
                }
              />
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Answer({ answer, path }: { answer: InterviewAnswer; path: string }) {
  // Videos are large, so each one loads only when HR opens it.
  const [open, setOpen] = useState(false);
  const { metrics: m } = answer;
  return (
    <details
      className="mt-2 rounded-lg border border-slate-200 p-3"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-medium">
        Xem câu trả lời · {Math.round(answer.duration)} giây · lần quay{' '}
        {answer.take}
      </summary>
      {open && (
        <div className="mt-2 space-y-2">
          <Media path={path} />
          <p className="text-xs text-slate-600">
            Nhìn về camera {percent(m.forward, m.samples)} · Khung ổn định{' '}
            {percent(m.stable, m.samples)} · Vắng mặt {m.absent}/{m.samples} mẫu
            · Nhiều người {m.multiple}/{m.samples} mẫu
          </p>
          <p className="text-xs text-slate-600">
            Chỉ số do trình duyệt ứng viên ước tính, chỉ để tham khảo và không
            tính điểm.
          </p>
        </div>
      )}
    </details>
  );
}

type Row = {
  key: string;
  text: string;
  points: string;
  limits: { prepSeconds?: number; maxSeconds?: number; maxTakes?: number };
};
let nextKey = 0;
const blank = (): Row => ({
  key: 'new-' + nextKey++,
  text: '',
  points: '',
  limits: {},
});
const toRows = (session: InterviewSession): Row[] =>
  session.questions.length
    ? session.questions.map((q) => ({
        key: q.id,
        text: q.text,
        points: q.expectedPoints.join('\n'),
        limits: {
          prepSeconds: q.prepSeconds,
          maxSeconds: q.maxSeconds,
          maxTakes: q.maxTakes,
        },
      }))
    : [blank()];

function Draft({
  session,
  saved,
}: {
  session: InterviewSession;
  saved: (next: InterviewSession) => void;
}) {
  const [rows, setRows] = useState(() => toRows(session));
  const [deadline, setDeadline] = useState(toInput(session.deadline));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const edit = (key: string, change: Partial<Row>) => {
    setMessage('');
    setRows((old) => old.map((r) => (r.key === key ? { ...r, ...change } : r)));
  };

  async function save(approve: boolean) {
    setError('');
    setMessage('');
    const questions = rows.map((r) => ({
      text: r.text.trim(),
      expectedPoints: r.points
        .split('\n')
        .map((p) => p.trim())
        .filter(Boolean),
      ...r.limits,
    }));
    const bad = questions.findIndex(
      (q) =>
        q.text.length < 10 ||
        q.expectedPoints.length < 2 ||
        q.expectedPoints.length > 4,
    );
    if (bad >= 0) {
      setError(
        `Câu ${bad + 1} cần ít nhất 10 ký tự và có 2–4 ý cần có, mỗi ý một dòng.`,
      );
      return;
    }
    const due = deadline ? new Date(deadline + ':00+07:00') : null;
    if (approve && !due) {
      setError('Hãy chọn hạn nộp trước khi duyệt.');
      return;
    }
    if (due && !(due.getTime() > Date.now())) {
      setError('Hạn nộp phải ở trong tương lai.');
      return;
    }
    if (
      approve &&
      !window.confirm(
        `Duyệt ${questions.length} câu hỏi, hạn nộp ${showTime(due!.toISOString())}?\nSau khi duyệt, bạn không sửa được câu hỏi và hạn nộp.`,
      )
    )
      return;
    setBusy(true);
    try {
      const { data } = await api.patch<InterviewSession>(
        '/recruitment/interviews/' + session.id,
        {
          questions,
          ...(due ? { deadline: due.toISOString() } : {}),
          ...(approve ? { approve: true } : {}),
        },
      );
      setRows(toRows(data));
      setMessage('Đã lưu nháp.');
      saved(data);
    } catch (e) {
      setError(reason(e, 'Không lưu được. Hãy kiểm tra kết nối và thử lại.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
    >
      {session.errorCode ? (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-950">
          {failures[session.errorCode] || failures.AI_UNAVAILABLE}
        </p>
      ) : (
        <p>Bản nháp do AI soạn. Hãy kiểm tra và sửa trước khi duyệt.</p>
      )}
      {rows.map((row, i) => (
        <fieldset
          key={row.key}
          disabled={busy}
          className="space-y-2 rounded-lg border border-slate-200 p-3"
        >
          <legend className="px-1 font-semibold">Câu {i + 1}</legend>
          <label className="block space-y-1">
            <span>Nội dung câu hỏi</span>
            <textarea
              className={field}
              rows={3}
              maxLength={500}
              value={row.text}
              onChange={(e) => edit(row.key, { text: e.target.value })}
            />
          </label>
          <label className="block space-y-1">
            <span>Ý cần có, 2–4 ý, mỗi ý một dòng. Ứng viên không thấy phần này.</span>
            <textarea
              className={field}
              rows={4}
              value={row.points}
              onChange={(e) => edit(row.key, { points: e.target.value })}
            />
          </label>
          {rows.length > 1 && (
            <button
              type="button"
              className="font-semibold text-red-700"
              aria-label={'Xóa câu ' + (i + 1)}
              onClick={() => {
                setMessage('');
                setRows((old) => old.filter((r) => r.key !== row.key));
              }}
            >
              Xóa câu này
            </button>
          )}
        </fieldset>
      ))}
      {rows.length < MAX_QUESTIONS && (
        <button
          type="button"
          className={secondary}
          disabled={busy}
          onClick={() => {
            setMessage('');
            setRows((old) => [...old, blank()]);
          }}
        >
          Thêm câu hỏi
        </button>
      )}
      <label className="block space-y-1">
        <span>Hạn nộp (giờ Việt Nam)</span>
        <input
          type="datetime-local"
          className={field}
          disabled={busy}
          value={deadline}
          onChange={(e) => {
            setMessage('');
            setDeadline(e.target.value);
          }}
        />
      </label>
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
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={secondary} disabled={busy}>
          Lưu nháp
        </button>
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() => void save(true)}
        >
          Duyệt và khóa câu hỏi
        </button>
      </div>
    </form>
  );
}
