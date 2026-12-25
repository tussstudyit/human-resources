'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CandidateTest, StartedTest } from '@/types/assessment';
import CameraStage, {
  type StageState,
} from '@/components/recruitment/CameraStage';
import { LETTERS, showTime } from '../shared';
import { secondScreen, unsuitable } from './device';
import { TestRules } from './TestInvitation';
import { messageOf, testApi, TestError, type TestCall } from './testApi';
import { useAnswers } from './useAnswers';
import { useMonitor } from './useMonitor';
import { clock, useCountdown } from './useCountdown';

const primary =
  'rounded-xl bg-rose-700 px-4 py-3 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50';
const secondary =
  'rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const panel =
  'space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-6 shadow-sm';

export default function TestRoom({ id, token }: { id: string; token: string }) {
  const call = useMemo(() => testApi(id, token), [id, token]);
  const [test, setTest] = useState<CandidateTest | null>();
  const [notice, setNotice] = useState('');
  const [round, setRound] = useState(0);
  const [running, setRunning] = useState(false);
  const load = useCallback(
    () =>
      call<{ test: CandidateTest | null }>('GET').then(
        (data) => setTest(data.test),
        (e) => setNotice(messageOf(e)),
      ),
    [call],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const leave = useCallback(
    (message = '') => {
      setNotice(message);
      setRunning(false);
      setRound((n) => n + 1);
      void load();
    },
    [load],
  );
  return (
    // The same element throughout, or the camera would restart with the test.
    <section className={running ? 'contents' : panel}>
      {!running && <h1 className="text-2xl font-bold">Bài thi trắc nghiệm</h1>}
      {notice && (
        <p role="alert" className="text-rose-800">
          {notice}
        </p>
      )}
      {test === undefined && !notice && <p role="status">Đang tải…</p>}
      {test === null && <p>Hồ sơ này không có bài thi.</p>}
      {test?.state === 'SUBMITTED' && (
        <p role="status" className="text-emerald-800">
          {test.timedOut
            ? 'Đã hết giờ. Bài thi được nộp tự động với các câu đã lưu.'
            : 'Bạn đã nộp bài thành công.'}{' '}
          Bộ phận tuyển dụng sẽ xem và phản hồi. Bạn có thể đóng trang này.
        </p>
      )}
      {test?.state === 'WAITING' && (
        <p>Bài thi mở lúc {showTime(test.opensAt)} (giờ Việt Nam).</p>
      )}
      {test?.state === 'MISSED' && (
        <p>
          Bài thi đã đóng lúc {showTime(test.closesAt)}. Hãy mở trang theo dõi
          hồ sơ để gửi yêu cầu hỗ trợ.
        </p>
      )}
      {(test?.state === 'OPEN' || test?.state === 'IN_PROGRESS') && (
        <Sitting
          key={round}
          test={test}
          call={call}
          leave={leave}
          running={setRunning}
        />
      )}
      {!running && (
        <a
          className="block w-fit font-semibold text-rose-700 underline"
          href={`/theo-doi-ho-so#${id}/${token}`}
        >
          Về trang theo dõi hồ sơ
        </a>
      )}
    </section>
  );
}

/** Holds the camera from the check until the test ends, so it never restarts. */
function Sitting({
  test,
  call,
  leave,
  running,
}: {
  test: CandidateTest;
  call: TestCall;
  leave: (message?: string) => void;
  running: (on: boolean) => void;
}) {
  const [started, setStarted] = useState<StartedTest>();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<StageState>();
  const [broken, setBroken] = useState('');
  const [round, setRound] = useState(0);
  const lost = useCallback((message = '') => {
    setStage(undefined);
    setBroken(message || 'Camera đã tắt.');
  }, []);
  const camera = test.cameraRequired ? { stage, broken: !!broken } : null;
  const restart = () => {
    setBroken('');
    setRound((n) => n + 1);
  };
  return (
    <>
      {open && test.cameraRequired && !broken && (
        <div
          className={
            started
              ? 'pointer-events-none fixed right-3 bottom-3 z-10 w-36 shadow-lg'
              : 'space-y-3'
          }
        >
          <CameraStage
            key={round}
            audio={false}
            interval={started ? 500 : 85}
            compact={!!started}
            close={lost}
          >
            {(state) => <Forward state={state} to={setStage} />}
          </CameraStage>
        </div>
      )}
      {started ? (
        <Exam
          started={started}
          camera={camera}
          restartCamera={restart}
          call={call}
          leave={leave}
        />
      ) : (
        <Entry
          test={test}
          call={call}
          open={open}
          cameraReady={!camera || !!stage?.ready}
          cameraError={broken}
          turnOn={() => {
            setOpen(true);
            if (broken) restart();
          }}
          begin={(next) => {
            setStarted(next);
            running(true);
          }}
        />
      )}
    </>
  );
}
function Forward({
  state,
  to,
}: {
  state: StageState;
  to: (state: StageState) => void;
}) {
  const { stream, sample, ready, capture } = state;
  useEffect(() => {
    to({ stream, sample, ready, capture });
  }, [stream, sample, ready, capture, to]);
  return null;
}

function Entry({
  test,
  call,
  open,
  cameraReady,
  cameraError,
  turnOn,
  begin,
}: {
  test: CandidateTest;
  call: TestCall;
  open: boolean;
  cameraReady: boolean;
  cameraError: string;
  turnOn: () => void;
  begin: (started: StartedTest) => void;
}) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [problem] = useState(unsuitable);
  const [extended, setExtended] = useState(secondScreen);
  useEffect(() => {
    const timer = setInterval(() => setExtended(secondScreen()), 1000);
    return () => clearInterval(timer);
  }, []);
  const resuming = test.state === 'IN_PROGRESS';
  if (problem)
    return (
      <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-950">
        {problem}
      </p>
    );
  async function start() {
    setBusy(true);
    setError('');
    try {
      // First, because the browser allows it only right after a click.
      await document.documentElement.requestFullscreen();
    } catch {
      setError(
        'Trình duyệt không cho mở toàn màn hình. Hãy cho phép rồi thử lại.',
      );
      setBusy(false);
      return;
    }
    try {
      begin(await call<StartedTest>('POST', '/start', { consent: true }));
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
      void document.exitFullscreen?.().catch(() => {});
    }
  }
  return (
    <>
      <TestRules test={test} />
      {resuming && (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-950">
          Bài thi đang chạy. Đồng hồ không dừng khi bạn rời trang.
        </p>
      )}
      {extended && (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-950">
          Máy đang nối màn hình thứ hai. Hãy ngắt màn hình đó; nếu vẫn dùng, bộ
          phận tuyển dụng sẽ thấy ghi nhận này.
        </p>
      )}
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 size-4"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
        />
        <span>
          Tôi đồng ý cho ghi các dữ liệu nêu trên
          {test.cameraRequired && ', gồm ảnh từ camera'}. Tôi tự làm bài, không
          nhờ người khác hay công cụ khác trả lời.
        </span>
      </label>
      {(error || cameraError) && (
        <p role="alert" className="text-rose-800">
          {error || cameraError}
        </p>
      )}
      {test.cameraRequired && (!open || cameraError) ? (
        <button className={primary} disabled={!agreed} onClick={turnOn}>
          {cameraError ? 'Thử lại camera' : 'Bật camera để kiểm tra'}
        </button>
      ) : (
        <button
          className={primary}
          disabled={!agreed || !cameraReady || busy}
          onClick={start}
        >
          {busy
            ? 'Đang mở đề…'
            : !cameraReady
              ? 'Hãy làm theo hướng dẫn trên khung camera'
              : resuming
                ? 'Làm tiếp'
                : `Bắt đầu ${test.durationMinutes} phút làm bài`}
        </button>
      )}
    </>
  );
}

const covers = {
  PAGE: {
    text: 'Bạn đang ở ngoài trang thi. Bấm vào trang này để làm tiếp.',
    action: 'Làm tiếp',
  },
  FULLSCREEN: {
    text: 'Bạn đã thoát toàn màn hình.',
    action: 'Quay lại toàn màn hình',
  },
  CAMERA: {
    text: 'Camera đang mất hình hoặc bị che. Hãy kiểm tra camera để làm tiếp.',
    action: 'Bật lại camera',
  },
};

function Exam({
  started,
  camera,
  restartCamera,
  call,
  leave,
}: {
  started: StartedTest;
  camera: { stage?: StageState; broken: boolean } | null;
  restartCamera: () => void;
  call: TestCall;
  leave: (message?: string) => void;
}) {
  const { questions, session } = started;
  const [current, setCurrent] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const stopped = (e: TestError) =>
    leave(
      e.code === 'OTHER_SESSION'
        ? 'Bài thi đang mở ở một cửa sổ khác. Bấm "Làm tiếp" nếu bạn muốn làm ở đây.'
        : e.code === 'TEST_CLOSED'
          ? ''
          : e.message,
    );
  const { choices, choose, flush, unsaved, offline } = useAnswers(
    started,
    call,
    stopped,
  );
  // At zero the server submits by itself; leaving only shows the result.
  const { seconds, sync } = useCountdown(started.test.remainingMs ?? 0, () =>
    leave(),
  );
  // Every report also brings the time left: HR may add some, and a computer
  // that slept has a clock that fell behind.
  const { cover, finish } = useMonitor({
    call,
    session,
    camera,
    minutes: started.test.durationMinutes,
    time: sync,
    stopped,
  });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
    };
  }, []);
  async function submit() {
    setSending(true);
    setError('');
    try {
      await flush();
      await finish();
      await call('POST', '/submit', {}, session);
      leave();
    } catch (e) {
      const failure = e as TestError;
      if (failure.status === 409) return stopped(failure);
      setError(messageOf(e));
      setSending(false);
    }
  }
  const question = questions[current];
  const empty = choices.filter((c) => c === null).length;
  return (
    <section
      className={panel + ' select-none print:hidden'}
      aria-label="Đang làm bài"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-bold">
          Câu {current + 1}/{questions.length}
        </h1>
        <p
          role="timer"
          aria-label="Thời gian còn lại"
          className={
            'rounded-lg px-3 py-1 text-lg font-bold tabular-nums ' +
            (seconds <= 60
              ? 'bg-rose-100 text-rose-900'
              : 'bg-slate-100 text-slate-900')
          }
        >
          {clock(seconds)}
        </p>
      </div>
      {cover ? (
        <div
          role="alert"
          className="space-y-3 rounded-xl bg-amber-50 p-6 text-amber-950"
        >
          <p className="text-base font-semibold">{covers[cover].text}</p>
          <p>Câu hỏi đang được che. Đồng hồ vẫn chạy.</p>
          <button
            className={primary}
            onClick={() => {
              if (cover === 'CAMERA') restartCamera();
              else if (!document.fullscreenElement)
                void document.documentElement
                  .requestFullscreen()
                  .catch(() => {});
            }}
          >
            {covers[cover].action}
          </button>
        </div>
      ) : (
        <fieldset className="space-y-2">
          <legend className="mb-3 text-base font-medium whitespace-pre-wrap">
            {question.text}
          </legend>
          {question.options.map((option, i) => (
            <label
              key={i}
              className={
                'flex cursor-pointer items-start gap-3 rounded-xl border p-3 ' +
                (choices[current] === i
                  ? 'border-rose-700 bg-rose-50'
                  : 'border-slate-200 hover:bg-slate-50')
              }
            >
              <input
                type="radio"
                name={'question-' + current}
                className="mt-1 size-4"
                checked={choices[current] === i}
                onChange={() => choose(current, i)}
              />
              <span className="whitespace-pre-wrap">
                {LETTERS[i]}. {option}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <p role="status" className={offline ? 'text-rose-800' : 'text-slate-600'}>
        {offline
          ? `Mất kết nối. ${unsaved} câu chưa lưu, đang thử lại. Đừng đóng trang.`
          : unsaved
            ? 'Đang lưu…'
            : 'Mọi câu đã chọn đều được lưu.'}
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          className={secondary}
          disabled={!current}
          onClick={() => setCurrent(current - 1)}
        >
          Câu trước
        </button>
        <button
          className={secondary}
          disabled={current === questions.length - 1}
          onClick={() => setCurrent(current + 1)}
        >
          Câu sau
        </button>
        <button className={primary} onClick={() => setConfirming(true)}>
          Nộp bài
        </button>
      </div>
      <nav aria-label="Danh sách câu hỏi" className="flex flex-wrap gap-2">
        {questions.map((q, i) => (
          <button
            key={i}
            aria-label={`Câu ${i + 1}, ${choices[i] === null ? 'chưa trả lời' : 'đã trả lời'}`}
            aria-current={i === current ? 'step' : undefined}
            onClick={() => setCurrent(i)}
            className={
              'size-10 rounded-lg border text-sm font-semibold ' +
              (choices[i] === null
                ? 'border-slate-300 bg-white text-slate-700'
                : 'border-emerald-700 bg-emerald-700 text-white') +
              (i === current ? ' ring-2 ring-rose-700 ring-offset-2' : '')
            }
          >
            {i + 1}
          </button>
        ))}
      </nav>
      {confirming && (
        <div
          role="alertdialog"
          aria-label="Xác nhận nộp bài"
          className="space-y-3 rounded-xl border border-slate-300 bg-slate-50 p-4"
        >
          <p>
            {empty
              ? `Còn ${empty} câu chưa trả lời. `
              : 'Bạn đã trả lời đủ các câu. '}
            Sau khi nộp, bạn không sửa được nữa.
          </p>
          {error && (
            <p role="alert" className="text-rose-800">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button className={primary} disabled={sending} onClick={submit}>
              {sending ? 'Đang nộp…' : 'Nộp bài ngay'}
            </button>
            <button
              className={secondary}
              disabled={sending}
              onClick={() => setConfirming(false)}
            >
              Làm tiếp
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
