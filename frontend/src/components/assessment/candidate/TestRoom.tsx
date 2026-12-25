'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CandidateTest, StartedTest } from '@/types/assessment';
import { LETTERS, showTime } from '../shared';
import { TestRules } from './TestInvitation';
import { messageOf, testApi, TestError, type TestCall } from './testApi';
import { useAnswers } from './useAnswers';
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
  const [started, setStarted] = useState<StartedTest>();
  const [notice, setNotice] = useState('');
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
      setStarted(undefined);
      setNotice(message);
      void load();
    },
    [load],
  );
  if (started)
    return (
      <Exam
        key={started.session}
        started={started}
        call={call}
        leave={leave}
      />
    );
  return (
    <section className={panel}>
      <h1 className="text-2xl font-bold">Bài thi trắc nghiệm</h1>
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
          Bài thi đã đóng lúc {showTime(test.closesAt)}. Hãy mở trang theo dõi hồ
          sơ để gửi yêu cầu hỗ trợ.
        </p>
      )}
      {(test?.state === 'OPEN' || test?.state === 'IN_PROGRESS') && (
        <Entry
          test={test}
          call={call}
          begin={(next) => {
            setNotice('');
            setStarted(next);
          }}
        />
      )}
      <a
        className="inline-block font-semibold text-rose-700 underline"
        href={`/theo-doi-ho-so#${id}/${token}`}
      >
        Về trang theo dõi hồ sơ
      </a>
    </section>
  );
}

function Entry({
  test,
  call,
  begin,
}: {
  test: CandidateTest;
  call: TestCall;
  begin: (started: StartedTest) => void;
}) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const resuming = test.state === 'IN_PROGRESS';
  return (
    <>
      <TestRules test={test} />
      {resuming && (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-950">
          Bài thi đang chạy. Đồng hồ không dừng khi bạn rời trang.
        </p>
      )}
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 size-4"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
        />
        <span>Tôi tự làm bài, không nhờ người khác hay công cụ khác trả lời.</span>
      </label>
      {error && (
        <p role="alert" className="text-rose-800">
          {error}
        </p>
      )}
      <button
        className={primary}
        disabled={!agreed || busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            begin(await call<StartedTest>('POST', '/start'));
          } catch (e) {
            setError(messageOf(e));
            setBusy(false);
          }
        }}
      >
        {busy
          ? 'Đang mở đề…'
          : resuming
            ? 'Làm tiếp'
            : `Bắt đầu ${test.durationMinutes} phút làm bài`}
      </button>
    </>
  );
}

function Exam({
  started,
  call,
  leave,
}: {
  started: StartedTest;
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
  useEffect(() => {
    // HR may add time, and a computer that slept has a clock that fell behind.
    const refresh = () =>
      call<{ test: CandidateTest }>('GET').then(
        ({ test }) =>
          test.state === 'IN_PROGRESS' ? sync(test.remainingMs!) : leave(),
        () => {},
      );
    const timer = setInterval(refresh, 20000);
    const visible = () => {
      if (!document.hidden) void refresh();
    };
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('beforeunload', warn);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('beforeunload', warn);
    };
  }, [call, sync, leave]);
  async function submit() {
    setSending(true);
    setError('');
    try {
      await flush();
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
    <section className={panel} aria-label="Đang làm bài">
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
      <p
        role="status"
        className={offline ? 'text-rose-800' : 'text-slate-600'}
      >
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
