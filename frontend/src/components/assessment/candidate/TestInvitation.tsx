'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ClipboardCheck } from 'lucide-react';
import type { CandidateTest } from '@/types/assessment';
import { showTime } from '../shared';
import { messageOf, testApi } from './testApi';

/** The test on the application page. Shows nothing when there is none. */
export default function TestInvitation({
  id,
  token,
}: {
  id: string;
  token: string;
}) {
  const [test, setTest] = useState<CandidateTest | null>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    let timer = 0;
    testApi(
      id,
      token,
    )<{ test: CandidateTest | null }>('GET')
      .then((data) => {
        if (!live) return;
        setTest(data.test);
        setError('');
        // Shows the button by itself when the time comes.
        if (data.test?.state === 'WAITING')
          timer = window.setTimeout(
            () => setRevision((n) => n + 1),
            Math.min(data.test.opensInMs + 1000, 3_600_000),
          );
      })
      .catch((e) => {
        if (live) setError(messageOf(e));
      });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, token, revision]);
  if (!test && !error) return null;
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-6 text-slate-900 shadow-sm">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <ClipboardCheck className="text-rose-700" aria-hidden />
        Bài thi trắc nghiệm
      </h2>
      {error && (
        <p role="alert" className="text-rose-800">
          {error}{' '}
          <button
            className="font-semibold underline"
            onClick={() => setRevision((n) => n + 1)}
          >
            Thử lại
          </button>
        </p>
      )}
      {test && test.state === 'SUBMITTED' && (
        <p role="status" className="text-emerald-800">
          Bài thi đã nộp lúc {showTime(test.submittedAt!)}. Bộ phận tuyển dụng
          sẽ xem và phản hồi.
        </p>
      )}
      {test && test.state === 'MISSED' && (
        <>
          <p>Bài thi đã đóng lúc {showTime(test.closesAt)}.</p>
          <p>
            Nếu bạn có lý do chính đáng, hãy gửi yêu cầu để bộ phận tuyển dụng
            gia hạn.
          </p>
        </>
      )}
      {test && ['WAITING', 'OPEN', 'IN_PROGRESS'].includes(test.state) && (
        <>
          <p>
            Bạn có thể vào thi bất cứ lúc nào từ <b>{showTime(test.opensAt)}</b>{' '}
            đến <b>{showTime(test.closesAt)}</b> (giờ Việt Nam).
          </p>
          <TestRules test={test} />
          {test.state === 'WAITING' ? (
            <p role="status" className="rounded-lg bg-slate-50 p-3 font-medium">
              Chưa tới giờ. Nút vào thi sẽ hiện ở đây.
            </p>
          ) : (
            <Link
              className="inline-block rounded-xl bg-rose-700 px-4 py-3 font-semibold text-white hover:bg-rose-800"
              href={`/bai-kiem-tra#${id}/${token}`}
            >
              {test.state === 'OPEN' ? 'Vào phòng thi' : 'Tiếp tục làm bài'}
            </Link>
          )}
        </>
      )}
      {test && test.state !== 'SUBMITTED' && (
        <Support
          requested={test.supportRequested}
          send={async (note) => {
            await testApi(id, token)('POST', '/support', { note });
            setRevision((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}

export function TestRules({ test }: { test: CandidateTest }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      <li>
        {test.questionCount} câu hỏi trong {test.durationMinutes} phút, mỗi câu
        có một đáp án đúng.
      </li>
      <li>
        Mỗi người có một lượt. Đồng hồ chạy liên tục từ lúc bắt đầu, kể cả khi
        bạn đóng trang.
      </li>
      <li>
        Câu trả lời được lưu ngay khi chọn. Nếu mất mạng hoặc lỡ đóng trang, hãy
        mở lại liên kết này để làm tiếp.
      </li>
      <li>Hết giờ, bài tự nộp với các câu đã lưu.</li>
      <li>
        Cần máy tính, Chrome hoặc Edge
        {test.cameraRequired && ', camera'} và chế độ toàn màn hình. Câu hỏi bị
        che khi bạn rời trang{test.cameraRequired && ' hoặc camera mất hình'}.
      </li>
      <li>
        Dữ liệu được ghi: lúc rời trang, thoát toàn màn hình, sao chép, in, màn
        hình thứ hai
        {test.cameraRequired &&
          '; camera chụp vài ảnh nhỏ và báo khi không thấy mặt hoặc có nhiều người'}
        . Không quay video, không ghi âm.
      </li>
      <li>
        Chỉ bộ phận nhân sự và quản lý tuyển dụng xem được. Các dấu hiệu này
        không tự loại hồ sơ của bạn; người xem sẽ tự đánh giá.
      </li>
    </ul>
  );
}

function Support({
  requested,
  send,
}: {
  requested: boolean;
  send: (note: string) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <details className="rounded-lg border border-slate-200 p-3">
      <summary className="cursor-pointer font-semibold">
        Tôi cần hỗ trợ hoặc không có camera
      </summary>
      {requested && (
        <p role="status" className="mt-2 text-emerald-800">
          Đã gửi yêu cầu. Bộ phận tuyển dụng sẽ xem và trả lời.
        </p>
      )}
      <form
        className="mt-3 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await send(note.trim());
            setNote('');
          } catch (err) {
            setError(messageOf(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block space-y-1">
          <span>Bạn cần hỗ trợ gì?</span>
          <textarea
            className="w-full rounded-lg border border-slate-300 p-2"
            rows={2}
            required
            minLength={5}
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
        <button
          className="rounded-xl border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50"
          disabled={busy}
        >
          {busy ? 'Đang gửi…' : requested ? 'Gửi lại yêu cầu' : 'Gửi yêu cầu'}
        </button>
      </form>
    </details>
  );
}
