'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type {
  Attempt,
  AttemptChange,
  AttemptList,
  TestNotice,
} from '@/types/assessment';
import { field, LETTERS, primary, reason, secondary, showTime } from './shared';

const names: Record<AttemptChange['action'], string> = {
  OPEN_NOW: 'Mở sớm',
  EXTEND: 'Gia hạn',
  ADD_TIME: 'Cộng giờ',
  WAIVE_CAMERA: 'Miễn camera',
  INVITE: 'Mời thi',
  RETAKE: 'Cho thi lại',
  ACCEPTED: 'Chấp nhận kết quả',
  NOT_PASSED: 'Xác nhận không đạt',
  INVITE_ANYWAY: 'Vẫn mời phỏng vấn',
  AUTO_CLOSE_ON: 'Mời thi tự động',
  AUTO_CLOSED: 'Tự loại do quá hạn làm bài',
  PAPER_NOT_READY: 'Đề chưa sẵn sàng',
};

/** Test results of one candidate, inside their profile. */
export default function AttemptReview({
  candidateId,
  version = 0,
  onChanged,
}: {
  candidateId: string;
  /** Goes up when something outside changed the test. */
  version?: number;
  onChanged?: () => void;
}) {
  const [data, setData] = useState<AttemptList>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    api
      .get<AttemptList>(`/assessment/candidates/${candidateId}/attempts`, {
        signal: ctrl.signal,
      })
      .then((r) => {
        if (ctrl.signal.aborted) return;
        setData(r.data);
        setError('');
      })
      .catch((e) => {
        if (!ctrl.signal.aborted)
          setError(reason(e, 'Không tải được bài thi.'));
      });
    return () => ctrl.abort();
  }, [candidateId, revision, version]);
  const refresh = () => setRevision((n) => n + 1);
  const changed = () => {
    refresh();
    onChanged?.();
  };
  const last = data?.attempts[0];
  return (
    <section
      aria-label="Bài thi trắc nghiệm"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">Bài thi trắc nghiệm</h3>
        <button className="font-semibold text-rose-700" onClick={refresh}>
          Tải lại
        </button>
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Đang tải…</p>}
      {data && !last && (
        <p>
          {data.testEnabled
            ? 'Ứng viên nộp hồ sơ trước khi vị trí này bật bài thi.'
            : 'Vị trí này chưa bật bài thi.'}
        </p>
      )}
      {data?.attempts.map((attempt, i) => (
        <Result
          key={attempt.id}
          attempt={attempt}
          latest={!i}
          changed={changed}
        />
      ))}
      {data?.testEnabled && (!last || last.status === 'SUBMITTED') && (
        <Action
          title={last ? 'Cho thi lại' : 'Mời thi'}
          send={(body) =>
            api.post(`/assessment/candidates/${candidateId}/attempts`, body)
          }
          done={changed}
        />
      )}
    </section>
  );
}

function Result({
  attempt: a,
  latest,
  changed,
}: {
  attempt: Attempt;
  latest: boolean;
  changed: () => void;
}) {
  const change = (action: string) => (body: object) =>
    api.post(`/assessment/attempts/${a.id}/changes`, { action, ...body });
  const waiting = a.status === 'SCHEDULED';
  const [opened] = useState(() => Date.now());
  return (
    <div className="space-y-3 border-t border-slate-200 pt-3">
      <p>
        <b>Lượt {a.number}: </b>
        {a.status === 'SUBMITTED' ? (
          <>
            <b className="text-base">
              đúng {a.score}/{a.questionCount} câu (
              {Math.round((a.score! * 100) / a.questionCount)}%)
            </b>
            , {a.submitReason === 'TIMEOUT' ? 'tự nộp khi hết giờ' : 'đã nộp'}{' '}
            lúc {showTime(a.submittedAt!)}
          </>
        ) : a.status === 'IN_PROGRESS' ? (
          <>đang làm, hết giờ lúc {showTime(a.expiresAt!)}</>
        ) : a.missed ? (
          <>không vào thi, đã đóng lúc {showTime(a.closesAt)}</>
        ) : (
          <>
            chưa thi, mở từ {showTime(a.opensAt)} đến {showTime(a.closesAt)}
          </>
        )}
      </p>
      {a.status === 'SUBMITTED' && (
        <p className="text-slate-600">
          Điểm bài thi để riêng, không cộng vào điểm CV.
        </p>
      )}
      {a.supportAt && (
        <p className="rounded-lg bg-amber-50 p-3 whitespace-pre-wrap text-amber-950">
          <b>Ứng viên cần hỗ trợ</b> ({showTime(a.supportAt)}): {a.supportNote}
        </p>
      )}
      {a.notices.length > 0 && (
        <Notices notices={a.notices} changed={changed} />
      )}
      {latest && a.status !== 'SUBMITTED' && (
        <div className="space-y-2">
          {waiting && !a.missed && Date.parse(a.opensAt) > opened && (
            <Action title="Mở sớm" send={change('OPEN_NOW')} done={changed} />
          )}
          {waiting && (
            <Action
              title="Gia hạn"
              extra="closesAt"
              send={change('EXTEND')}
              done={changed}
            />
          )}
          <Action
            title="Cộng giờ"
            extra="minutes"
            send={change('ADD_TIME')}
            done={changed}
          />
          {a.cameraRequired && (
            <Action
              title="Miễn camera"
              send={change('WAIVE_CAMERA')}
              done={changed}
            />
          )}
        </div>
      )}
      {a.monitoring && <Monitoring attempt={a} />}
      {a.status === 'SUBMITTED' && a.paper && (
        <details>
          <summary className="cursor-pointer font-semibold">
            Xem từng câu
          </summary>
          <ol className="mt-3 space-y-4">
            {a.paper.map((q, position) => {
              const choice =
                a.answers.find((x) => x.position === position)?.choice ?? null;
              return (
                <li key={position} className="space-y-1">
                  <p className="font-medium whitespace-pre-wrap">
                    {position + 1}. {q.text}
                  </p>
                  <ul>
                    {q.options.map((option, i) => (
                      <li
                        key={i}
                        className={
                          'whitespace-pre-wrap ' +
                          (i === q.correct
                            ? 'font-semibold text-emerald-800'
                            : i === choice
                              ? 'text-red-800'
                              : 'text-slate-600')
                        }
                      >
                        {LETTERS[i]}. {option}
                        {i === q.correct && ' (đáp án đúng)'}
                        {i === choice && ' (ứng viên chọn)'}
                      </li>
                    ))}
                  </ul>
                  {choice === null && (
                    <p className="text-slate-600">Không trả lời.</p>
                  )}
                </li>
              );
            })}
          </ol>
        </details>
      )}
      {a.changes.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">
            Lịch sử thay đổi ({a.changes.length})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {a.changes.map((c) => (
              <li key={c.id}>
                {showTime(c.createdAt)}, {c.actor}: {names[c.action]}
                {c.detail?.minutes && ` ${c.detail.minutes} phút`}
                {c.detail?.to && ` tới ${showTime(c.detail.to)}`}.
                {c.reason && ` Lý do: ${c.reason}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

const mails: Record<TestNotice['kind'], string> = {
  SCHEDULED: 'Xác nhận lịch thi',
  OPENED: 'Bài thi đã mở',
  CLOSING: 'Nhắc trước khi đóng 24 giờ',
  REMINDER: 'HR nhắc làm bài',
  EXPIRED: 'Báo hồ sơ đã đóng',
};
export function mailState({
  status,
  detail,
  sentAt,
}: Pick<TestNotice, 'status' | 'detail' | 'sentAt'>) {
  switch (status) {
    case 'SENT':
      return 'đã gửi lúc ' + showTime(sentAt!);
    case 'FAILED':
      return 'gửi không thành công';
    case 'UNKNOWN':
      return 'chưa rõ đã tới hay chưa';
    case 'CANCELLED':
      return 'không gửi vì không còn phù hợp';
    case 'WAITING':
      return detail === 'NOT_CONFIGURED'
        ? 'chưa gửi, hệ thống chưa cấu hình gửi thư bài thi'
        : detail
          ? 'chưa gửi được, đang thử lại'
          : 'đang chờ gửi';
    default:
      return 'đang gửi';
  }
}
function Notices({
  notices,
  changed,
}: {
  notices: TestNotice[];
  changed: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function resend(id: string) {
    setBusy(true);
    setError('');
    try {
      await api.post(`/assessment/notices/${id}/resend`);
      changed();
    } catch (e) {
      setError(reason(e, 'Chưa gửi lại được.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-1">
      <p className="font-semibold">Thư gửi ứng viên</p>
      <ul className="space-y-1">
        {notices.map((n) => (
          <li key={n.id}>
            {mails[n.kind]}: {mailState(n)}
            {n.kind === 'EXPIRED' &&
              n.status === 'WAITING' &&
              !n.detail &&
              ' (chỉ gửi từ 8 đến 21 giờ)'}
            .{' '}
            {(n.status === 'FAILED' || n.status === 'UNKNOWN') && (
              <button
                className="font-semibold text-rose-700 underline"
                disabled={busy}
                onClick={() => resend(n.id)}
              >
                Gửi lại
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

const signs: Record<string, string> = {
  START: 'Bắt đầu',
  RANDOM: 'Ngẫu nhiên',
  TAB_HIDDEN: 'Chuyển tab hoặc thu nhỏ trang',
  FOCUS_LOST: 'Bấm sang cửa sổ khác',
  FULLSCREEN_EXIT: 'Thoát toàn màn hình',
  COPY: 'Thử sao chép',
  PASTE: 'Thử dán',
  CONTEXT_MENU: 'Bấm chuột phải',
  PRINT: 'Thử in trang',
  SECOND_SCREEN: 'Có màn hình thứ hai',
  FACE_ABSENT: 'Không thấy khuôn mặt',
  MULTIPLE_FACES: 'Có nhiều khuôn mặt',
  CAMERA_OFF: 'Camera tắt hoặc mất hình',
  CAMERA_COVERED: 'Camera bị che',
  SIGNAL_LOST: 'Mất tín hiệu giám sát',
};
const marks = {
  CLEAR: ['Không đáng ngại', 'bg-emerald-50 text-emerald-900'],
  REVIEW: ['Cần xem', 'bg-amber-50 text-amber-950'],
  CLOSE_REVIEW: ['Cần xem kỹ', 'bg-red-50 text-red-900'],
} as const;
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

function Monitoring({ attempt: a }: { attempt: Attempt }) {
  const { level, reasons } = a.monitoring!;
  const [label, tone] = marks[level];
  return (
    <div className="space-y-3">
      <div className={'space-y-2 rounded-lg p-3 ' + tone}>
        <p>
          Giám sát: <b>{label}</b>
        </p>
        {reasons.length > 0 && (
          <ul className="list-disc space-y-1 pl-5">
            {reasons.map((r) => (
              <li key={r.text}>{r.text}</li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-slate-600">
        Các dấu hiệu này không phải bằng chứng gian lận và không làm thay đổi
        điểm. Hãy xem ảnh, thời điểm và hỏi ứng viên trước khi kết luận.
        {!a.cameraRequired && ' Lượt thi này được miễn camera.'}
      </p>
      {a.events.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">
            Dòng thời gian ({a.events.length})
          </summary>
          <ol className="mt-2 max-h-64 space-y-1 overflow-y-auto">
            {a.events.map((e) => (
              <li key={e.id}>
                <span className="tabular-nums">{time(e.at)}</span>{' '}
                {signs[e.type] ?? e.type}
                {e.durationMs !== null &&
                  `, ${Math.max(1, Math.round(e.durationMs / 1000))} giây`}
              </li>
            ))}
          </ol>
        </details>
      )}
      {a.photos.length > 0 && <Photos attempt={a} />}
      {a.photosRemovedAt && (
        <p className="text-slate-600">
          Ảnh từ camera đã tự xóa sau 30 ngày, ngày{' '}
          {showTime(a.photosRemovedAt)}.
        </p>
      )}
    </div>
  );
}

/** Loaded only when opened, with the HR session; the pictures have no public link. */
function Photos({ attempt: a }: { attempt: Attempt }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">
        Ảnh từ camera ({a.photos.length})
      </summary>
      {open && (
        <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {a.photos.map((p) => (
            <li key={p.id}>
              <Photo
                path={`/assessment/attempts/${a.id}/photos/${p.id}`}
                label={`${time(p.at)} ${signs[p.reason] ?? p.reason}`}
              />
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
function Photo({ path, label }: { path: string; label: string }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    let made = '';
    api
      .get<Blob>(path, { responseType: 'blob', signal: ctrl.signal })
      .then(({ data }) => {
        if (ctrl.signal.aborted) return;
        made = URL.createObjectURL(data);
        setUrl(made);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => {
      ctrl.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [path]);
  return (
    <figure className="space-y-1">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={label} className="w-full rounded-lg" />
      ) : (
        <p className="grid aspect-4/3 place-items-center rounded-lg bg-slate-100 text-xs">
          {failed ? 'Không tải được ảnh' : 'Đang tải…'}
        </p>
      )}
      <figcaption className="text-xs text-slate-600">{label}</figcaption>
    </figure>
  );
}

/** Every change to a test needs a reason, which stays in its history. */
export function Action({
  title,
  extra,
  note,
  optional = false,
  main = false,
  send,
  done,
}: {
  title: string;
  extra?: 'minutes' | 'closesAt';
  /** What the button will do, shown before it is pressed. */
  note?: string;
  /** The reason may stay empty. */
  optional?: boolean;
  /** The one button to press first. */
  main?: boolean;
  send: (body: object) => Promise<unknown>;
  done: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const [value, setValue] = useState(extra === 'minutes' ? '15' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!open)
    return (
      <button className={(main ? primary : secondary) + ' mr-2'} onClick={() => setOpen(true)}>
        {title}
      </button>
    );
  return (
    <form
      aria-label={title}
      className="space-y-3 rounded-lg border border-slate-200 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          await send({
            reason: why.trim(),
            ...(extra === 'minutes' && { minutes: Number(value) }),
            // The box has no zone; HR means Vietnam time.
            ...(extra === 'closesAt' && {
              closesAt: new Date(value + ':00+07:00').toISOString(),
            }),
          });
          setOpen(false);
          setWhy('');
          done();
        } catch (err) {
          setError(reason(err, 'Không thực hiện được. Hãy thử lại.'));
        } finally {
          setBusy(false);
        }
      }}
    >
      {note && <p>{note}</p>}
      {extra && (
        <label className="block space-y-1">
          <span className="font-medium">
            {extra === 'minutes'
              ? 'Số phút cộng thêm'
              : 'Hạn mới (giờ Việt Nam)'}
          </span>
          <input
            className={field}
            required
            type={extra === 'minutes' ? 'number' : 'datetime-local'}
            min={extra === 'minutes' ? 1 : undefined}
            max={extra === 'minutes' ? 120 : undefined}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
      )}
      <label className="block space-y-1">
        <span className="font-medium">
          {optional ? 'Ghi chú (không bắt buộc)' : 'Lý do'}
        </span>
        <input
          className={field}
          required={!optional}
          minLength={5}
          maxLength={500}
          value={why}
          onChange={(e) => setWhy(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button className={primary} disabled={busy}>
          {busy ? 'Đang lưu…' : title}
        </button>
        <button
          type="button"
          className={secondary}
          onClick={() => setOpen(false)}
        >
          Đóng
        </button>
      </div>
    </form>
  );
}
