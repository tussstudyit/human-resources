'use client';
import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2 } from 'lucide-react';
import { API_URL } from '@/lib/api';
import type { CandidateInterview, CandidateQuestion } from '@/types/recruitment';
import CameraStage, { type StageState } from './CameraStage';
import InterviewCameraStudio from './InterviewCameraStudio';
import { useClipRecorder, type Clip } from './useClipRecorder';
import { AUDIBLE, useMicLevel } from './useMicLevel';
import { button } from './vision';

const secondary =
  'rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const MIN_SECONDS = 3;

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
type Call = <T>(path: string, init?: RequestInit) => Promise<T>;
const caller =
  (id: string, token: string): Call =>
  async (path, init) => {
    let res: Response;
    try {
      res = await fetch(
        API_URL + '/recruitment/candidates/' + id + '/interview' + path,
        {
          ...init,
          cache: 'no-store',
          headers: { ...init?.headers, 'X-Tracking-Token': token },
        },
      );
    } catch {
      throw new RequestError('Mất kết nối máy chủ. Hãy kiểm tra mạng.', 0);
    }
    const body = await res.json().catch(() => null);
    if (!res.ok)
      throw new RequestError(
        res.status === 413
          ? 'Video vượt giới hạn 16 MiB. Hãy quay ngắn hơn.'
          : res.status === 429
            ? 'Bạn gửi quá nhanh. Hãy thử lại sau một phút.'
            : typeof body?.message === 'string'
              ? body.message
              : 'Máy chủ chưa xử lý được. Hãy thử lại.',
        res.status,
      );
    return body;
  };
const messageOf = (e: unknown) =>
  e instanceof Error ? e.message : 'Có lỗi xảy ra. Hãy thử lại.';

/** Shows the approved interview, or the optional intro video when there is none. */
export default function InterviewRoom({
  id,
  token,
  onActive,
}: {
  id: string;
  token: string;
  onActive?: (active: boolean) => void;
}) {
  const [state, setState] = useState<{ interview: CandidateInterview | null }>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    caller(
      id,
      token,
    )<{ interview: CandidateInterview | null }>('')
      .then((next) => {
        if (!live) return;
        setState(next);
        setError('');
      })
      .catch((e) => {
        if (!live) return;
        // A server without this feature still offers the intro video.
        if (e instanceof RequestError && e.status === 404)
          setState({ interview: null });
        else setError(messageOf(e));
      });
    return () => {
      live = false;
    };
  }, [id, token, revision]);
  if (state && !state.interview)
    return <InterviewCameraStudio id={id} token={token} />;
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Camera className="text-rose-700" />
        Phỏng vấn video
      </h2>
      {error && (
        <p role="alert" className="text-sm text-rose-800">
          {error}{' '}
          <button
            className="font-semibold underline"
            onClick={() => setRevision((n) => n + 1)}
          >
            Tải lại
          </button>
        </p>
      )}
      {!state && !error && <p role="status">Đang tải…</p>}
      {state?.interview &&
        (state.interview.status === 'SUBMITTED' ? (
          <p role="status" className="flex gap-2 text-emerald-800">
            <CheckCircle2 />
            Bạn đã gửi đủ câu trả lời. Bộ phận tuyển dụng sẽ xem và phản hồi.
          </p>
        ) : (
          <Room
            interview={state.interview}
            call={caller(id, token)}
            reload={() => setRevision((n) => n + 1)}
            onActive={onActive}
          />
        ))}
    </section>
  );
}

function Room({
  interview,
  call,
  reload,
  onActive,
}: {
  interview: CandidateInterview;
  call: Call;
  reload: () => void;
  onActive?: (active: boolean) => void;
}) {
  const { questions } = interview;
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const sent = questions.filter((q) => q.submitted).length;
  const longest = questions.reduce(
    (sum, q) => sum + (q.submitted ? 0 : q.prepSeconds + q.maxSeconds),
    0,
  );
  useEffect(() => {
    onActive?.(open);
    if (!open) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      onActive?.(false);
    };
  }, [open, onActive]);
  if (open)
    return (
      <Interview
        questions={questions}
        call={call}
        close={(message = '') => {
          setError(message);
          setOpen(false);
          reload();
        }}
      />
    );
  return (
    <div className="space-y-4 text-sm leading-6">
      <ul className="list-disc space-y-1 pl-5">
        <li>
          {questions.length} câu hỏi
          {sent > 0 && `, bạn đã gửi ${sent} câu`}. Cần tối đa khoảng{' '}
          {Math.ceil(longest / 60)} phút, chưa tính thời gian xem lại.
        </li>
        <li>
          Mỗi câu có thời gian chuẩn bị, sau đó máy tự quay. Bạn xem lại rồi mới
          gửi.
        </li>
        <li>
          Hạn nộp:{' '}
          <b>
            {new Date(interview.deadline).toLocaleString('vi-VN', {
              timeZone: 'Asia/Ho_Chi_Minh',
            })}
          </b>{' '}
          (giờ Việt Nam).
        </li>
        <li>
          Dữ liệu được gửi: video có tiếng, ảnh đầu video và chỉ số camera như tỷ
          lệ nhìn về camera, số lần vắng mặt.
        </li>
        <li>
          Người xem: bộ phận nhân sự và quản lý tuyển dụng. Chỉ số camera chỉ để
          tham khảo, không tính điểm.
        </li>
        <li>
          Nếu mất mạng hoặc lỡ đóng trang, hãy mở lại liên kết này để làm tiếp câu
          chưa gửi.
        </li>
      </ul>
      {error && (
        <p role="alert" className="text-rose-800">
          {error}
        </p>
      )}
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 size-4"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
        />
        <span>Tôi đồng ý quay và gửi các dữ liệu nêu trên.</span>
      </label>
      <button
        className={button}
        disabled={!agreed}
        onClick={() => {
          setError('');
          setOpen(true);
        }}
      >
        {sent ? 'Bật camera và làm tiếp' : 'Bật camera và mic'}
      </button>
      <Alternative chosen={interview.alternative} call={call} reload={reload} />
    </div>
  );
}

function Alternative({
  chosen,
  call,
  reload,
}: {
  chosen?: string | null;
  call: Call;
  reload: () => void;
}) {
  const [preference, setPreference] = useState('IN_PERSON');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (chosen)
    return (
      <p role="status" className="rounded-lg bg-slate-50 p-3">
        Đã ghi nhận: bạn muốn{' '}
        {chosen === 'TEXT' ? 'trả lời bằng văn bản' : 'phỏng vấn trực tiếp'}. Bộ
        phận tuyển dụng sẽ liên hệ. Bạn vẫn có thể quay video nếu muốn.
      </p>
    );
  return (
    <details className="rounded-lg border border-slate-200 p-3">
      <summary className="cursor-pointer font-semibold">
        Tôi không dùng được camera hoặc mic
      </summary>
      <form
        className="mt-3 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await call('/alternative', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ preference, note: note.trim() }),
            });
            reload();
          } catch (err) {
            setError(messageOf(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>Yêu cầu này không ảnh hưởng đến kết quả ứng tuyển của bạn.</p>
        <label className="block space-y-1">
          <span>Bạn muốn</span>
          <select
            className="w-full rounded-lg border border-slate-300 p-2"
            value={preference}
            onChange={(e) => setPreference(e.target.value)}
          >
            <option value="IN_PERSON">Phỏng vấn trực tiếp</option>
            <option value="TEXT">Trả lời bằng văn bản</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span>Ghi chú (không bắt buộc)</span>
          <textarea
            className="w-full rounded-lg border border-slate-300 p-2"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-rose-800">
            {error}
          </p>
        )}
        <button className={secondary} disabled={busy}>
          {busy ? 'Đang gửi…' : 'Gửi yêu cầu'}
        </button>
      </form>
    </details>
  );
}

type Phase = 'check' | 'ready' | 'answer' | 'review';
function Interview({
  questions,
  call,
  close,
}: {
  questions: CandidateQuestion[];
  call: Call;
  close: (message?: string) => void;
}) {
  // Order and progress are fixed on entry; the server stays the authority.
  const [queue, setQueue] = useState(() =>
    questions.filter((q) => !q.submitted),
  );
  const [phase, setPhase] = useState<Phase>('check');
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<Clip>();
  const [problem, setProblem] = useState('');
  const question = queue[0];
  const number = questions.findIndex((q) => q.id === question.id) + 1;
  function next() {
    setClip(undefined);
    setProblem('');
    if (queue.length === 1) return close();
    setQueue(queue.slice(1));
    setPhase('ready');
  }
  return (
    <div className="space-y-4">
      <CameraStage
        close={close}
        recording={recording}
        hidden={phase === 'review'}
      >
        {(stage) => (
          <>
            {phase === 'check' && (
              <Check stage={stage} pass={() => setPhase('ready')} />
            )}
            {phase === 'ready' && (
              <div className="space-y-3 text-sm">
                <h3 className="font-bold">
                  Câu {number}/{questions.length}
                </h3>
                {problem && (
                  <p role="alert" className="text-rose-800">
                    {problem}
                  </p>
                )}
                {question.canRecord ? (
                  <>
                    <p>
                      Khi bấm nút, câu hỏi hiện ra. Bạn có {question.prepSeconds}{' '}
                      giây chuẩn bị và tối đa {question.maxSeconds} giây trả lời.
                    </p>
                    <button
                      className={button}
                      onClick={() => {
                        setProblem('');
                        setPhase('answer');
                      }}
                    >
                      Xem câu hỏi
                    </button>
                  </>
                ) : (
                  <p>
                    Bạn đã dùng hết số lần quay của câu này mà chưa gửi. Hãy tắt
                    camera, chọn “Tôi không dùng được camera hoặc mic” để bộ phận
                    tuyển dụng hỗ trợ.
                  </p>
                )}
              </div>
            )}
            {phase === 'answer' && stage.stream && (
              <Answer
                key={question.takesUsed}
                question={question}
                number={number}
                total={questions.length}
                stage={{ ...stage, stream: stage.stream }}
                begin={async () => {
                  const { takesUsed } = await call<{ takesUsed: number }>(
                    '/answers/' + question.id + '/takes',
                    { method: 'POST' },
                  );
                  return takesUsed;
                }}
                recording={setRecording}
                done={(result, takesUsed) => {
                  setRecording(false);
                  setQueue(([first, ...rest]) => [
                    {
                      ...first,
                      takesUsed,
                      canRecord: takesUsed <= first.maxTakes,
                    },
                    ...rest,
                  ]);
                  setClip(result);
                  setPhase('review');
                }}
                fail={(message, takesUsed) => {
                  setRecording(false);
                  setProblem(message);
                  if (takesUsed)
                    setQueue(([first, ...rest]) => [
                      {
                        ...first,
                        takesUsed,
                        canRecord: takesUsed <= first.maxTakes,
                      },
                      ...rest,
                    ]);
                  setPhase('ready');
                }}
              />
            )}
          </>
        )}
      </CameraStage>
      {phase === 'review' && clip && (
        <Review
          clip={clip}
          question={question}
          number={number}
          total={questions.length}
          call={call}
          next={next}
          retake={() => {
            setClip(undefined);
            setProblem('');
            setPhase('ready');
          }}
        />
      )}
      <button
        onClick={() => close()}
        className="block min-h-11 text-sm font-semibold text-slate-600"
      >
        Tắt camera và làm tiếp sau
      </button>
    </div>
  );
}

function Check({ stage, pass }: { stage: StageState; pass: () => void }) {
  const { level, heard } = useMicLevel(stage.stream);
  return (
    <div className="space-y-3 text-sm">
      <label className="block space-y-1">
        <span>
          Âm lượng mic ·{' '}
          {heard ? 'Đã nghe thấy tiếng' : 'Hãy nói thử vài câu để kiểm tra mic'}
        </span>
        <progress
          aria-label="Âm lượng mic"
          className="block w-full accent-teal-600"
          max={1}
          value={Math.min(1, level / (AUDIBLE * 10))}
        />
      </label>
      <button
        className={button}
        disabled={!stage.ready || !heard}
        onClick={pass}
      >
        Tiếp tục
      </button>
    </div>
  );
}

function Answer({
  question,
  number,
  total,
  stage,
  begin,
  recording,
  done,
  fail,
}: {
  question: CandidateQuestion;
  number: number;
  total: number;
  stage: StageState & { stream: MediaStream };
  begin: () => Promise<number>;
  recording: (on: boolean) => void;
  done: (clip: Clip, takesUsed: number) => void;
  fail: (message: string, takesUsed?: number) => void;
}) {
  const take = useRef(0);
  const begun = useRef(false);
  const mounted = useRef(true);
  const [left, setLeft] = useState(question.prepSeconds);
  const [starting, setStarting] = useState(false);
  const { seconds, start, stop } = useClipRecorder({
    stream: stage.stream,
    sample: stage.sample,
    maxSeconds: question.maxSeconds,
    done: (clip) => done(clip, take.current),
    close: (message) => fail(message, take.current),
  });
  async function record() {
    if (begun.current) return;
    begun.current = true;
    setStarting(true);
    try {
      take.current = await begin();
    } catch (e) {
      if (mounted.current) fail(messageOf(e));
      return;
    }
    if (mounted.current && start()) recording(true);
  }
  const latest = useRef(record);
  useEffect(() => {
    latest.current = record;
  });
  useEffect(() => {
    mounted.current = true;
    const end = performance.now() + question.prepSeconds * 1000;
    const timer = window.setInterval(() => {
      const rest = Math.ceil((end - performance.now()) / 1000);
      setLeft(Math.max(0, rest));
      if (rest <= 0) {
        clearInterval(timer);
        void latest.current();
      }
    }, 200);
    return () => {
      mounted.current = false;
      clearInterval(timer);
    };
  }, [question.prepSeconds]);
  return (
    <div className="space-y-3 text-sm">
      <h3 className="font-bold">
        Câu {number}/{total}
      </h3>
      <p className="text-base font-medium">{question.text}</p>
      {seconds === null ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="timer">
            {starting ? 'Đang bắt đầu quay…' : `Chuẩn bị · còn ${left} giây`}
          </p>
          <button className={button} disabled={starting} onClick={record}>
            Trả lời ngay
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <b className="text-rose-700">
            ● Đang quay · {seconds}/{question.maxSeconds} giây
          </b>
          <button
            className={button}
            disabled={seconds < MIN_SECONDS}
            onClick={stop}
          >
            Dừng và xem lại
          </button>
        </div>
      )}
    </div>
  );
}

function Review({
  clip,
  question,
  number,
  total,
  call,
  next,
  retake,
}: {
  clip: Clip;
  question: CandidateQuestion;
  number: number;
  total: number;
  call: Call;
  next: () => void;
  retake: () => void;
}) {
  const player = useRef<HTMLVideoElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rejected, setRejected] = useState(false);
  useEffect(() => {
    const url = URL.createObjectURL(clip.blob);
    if (player.current) player.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [clip]);
  const left = question.maxTakes - question.takesUsed;
  async function send() {
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append(
        'video',
        clip.blob,
        'answer.' + (clip.blob.type.includes('mp4') ? 'mp4' : 'webm'),
      );
      body.append(
        'metrics',
        JSON.stringify({
          ...clip.stats,
          blink: true,
          lightingOk: true,
          consent: true,
        }),
      );
      await call('/answers/' + question.id, { method: 'POST', body });
      next();
    } catch (e) {
      // The reply to an earlier attempt may have been lost on the way back.
      if (e instanceof RequestError && e.status === 409) {
        const now = await call<{ interview: CandidateInterview | null }>(
          '',
        ).catch(() => null);
        if (
          now?.interview?.status === 'SUBMITTED' ||
          now?.interview?.questions.find((q) => q.id === question.id)?.submitted
        )
          return next();
      }
      setRejected(e instanceof RequestError && e.status === 400);
      setError(messageOf(e));
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3 text-sm">
      <h3 className="font-bold">
        Xem lại câu {number}/{total}
      </h3>
      <p>{question.text}</p>
      <video
        ref={player}
        className="max-h-80 w-full rounded-xl bg-black"
        controls
        playsInline
      />
      {error && (
        <p role="alert" className="text-rose-800">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button className={button} disabled={busy} onClick={send}>
          {busy ? 'Đang gửi…' : error ? 'Gửi lại' : 'Gửi câu trả lời'}
        </button>
        {(left > 0 || (rejected && question.canRecord)) && (
          <button className={secondary} disabled={busy} onClick={retake}>
            Quay lại câu này{left > 0 && ` (còn ${left} lần)`}
          </button>
        )}
      </div>
      <p className="text-slate-600">Sau khi gửi, bạn không sửa được câu này.</p>
    </div>
  );
}
