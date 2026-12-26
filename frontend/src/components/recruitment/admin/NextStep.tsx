'use client';
import { useState } from 'react';
import { Copy, ExternalLink, Video } from 'lucide-react';
import { Action } from '@/components/assessment/AttemptReview';
import TestActions from '@/components/assessment/TestActions';
import { reason, showTime } from '@/components/assessment/shared';
import { api } from '@/lib/api';
import {
  approveEvaluation,
  scheduleCandidateInterview,
} from '@/lib/api/recruitment';
import { useToastStore } from '@/store/useToastStore';
import type { ExamResult } from '@/types/assessment';
import type { Candidate, EvaluationHistory } from '@/types/recruitment';
import {
  deliveries,
  deliveryText,
  meetingOf,
  turnDownBlock,
  type Situation,
} from './profileState';
import { profile } from './stage';

/** Title and explanation of a test, which has the most cases. */
function testCopy(r: ExamResult): [string, string] {
  const score = `Đúng ${r.score}/${r.questionCount} câu, cần ${r.needed} câu để đạt.`;
  if (r.state === 'WAITING')
    return ['Chưa cần làm gì', `Bài thi mở lúc ${showTime(r.opensAt!)}.`];
  if (r.state === 'OPEN')
    return [
      'Đang chờ ứng viên thi',
      `Bài thi đóng lúc ${showTime(r.closesAt!)}.`,
    ];
  if (r.state === 'IN_PROGRESS')
    return ['Ứng viên đang làm bài', 'Kết quả sẽ có khi ứng viên nộp bài.'];
  if (r.state === 'MISSED')
    return [
      'Ứng viên không vào thi',
      `Bài thi đã đóng lúc ${showTime(r.closesAt!)}. Bạn có thể gia hạn hoặc từ chối.`,
    ];
  if (r.decision === 'NOT_PASSED')
    return ['Gửi thư kết quả', score + ' HR đã xác nhận không đạt.'];
  if (r.todo === 'REVIEW')
    return [
      'Xem cảnh báo rồi chốt kết quả',
      score + ' Xem dòng thời gian và ảnh ở thẻ Bài thi trước.',
    ];
  if (r.todo === 'INTERVIEW')
    return [
      'Hẹn lịch phỏng vấn',
      r.decision === 'INVITE_ANYWAY' ? score + ' HR vẫn chọn mời.' : score,
    ];
  return ['Xác nhận kết quả bài thi', score];
}

function copy(
  state: Situation,
  candidate: Candidate,
  test: ExamResult | undefined,
): [string, string] {
  const data = profile(candidate);
  switch (state) {
    case 'closed':
      if (data?.rejection?.scenario === 'TEST_NOT_TAKEN')
        return [
          'Tự loại do quá hạn làm bài',
          'Ứng viên không vào thi trước khi bài đóng. Nếu có lý do chính đáng, bạn có thể gia hạn để mở lại hồ sơ.',
        ];
      return [
        data?.rejection ? 'Đã từ chối ứng viên' : 'Đã lưu kho nhân tài',
        'Hồ sơ đã đóng, không gửi thêm thư.',
      ];
    case 'upcoming': {
      const slot = meetingOf(candidate)!;
      return [
        slot.time
          ? 'Phỏng vấn lúc ' + showTime(slot.time)
          : 'Đã hẹn phỏng vấn',
        slot.rsvpStatus === 'CONFIRMED'
          ? 'Ứng viên đã xác nhận tham gia.'
          : slot.rsvpStatus === 'RESCHEDULE_REQUESTED'
            ? 'Ứng viên xin đổi giờ. Hãy liên hệ để thống nhất giờ mới.'
            : 'Đang chờ ứng viên xác nhận.',
      ];
    }
    case 'sending':
      return ['Đang gửi thư', 'Trạng thái sẽ tự cập nhật sau ít giây.'];
    case 'unclear':
      return [
        'Kiểm tra thư đã gửi',
        'Chưa rõ thư đã tới hay chưa, nên hệ thống không tự gửi lại.',
      ];
    case 'held':
      return [
        'Phản hồi sau phỏng vấn',
        'Buổi phỏng vấn đã qua. Lưu kho nhân tài nằm trong menu Thao tác khác.',
      ];
    case 'scoring':
      return [
        'Đang chấm CV',
        'Bạn có thể đọc CV trong lúc chờ, hoặc bấm Chấm lại CV ở góc trên nếu đợi quá lâu.',
      ];
    case 'awaitingTest':
      return [
        'Chưa mời thi',
        candidate.matchScore == null
          ? 'CV chưa có điểm. Chấm lại CV, hoặc mời thi luôn.'
          : 'Ứng viên chưa có lịch thi. Bạn có thể mời thi ngay.',
      ];
    case 'test':
      return testCopy(test!);
    case 'unscored':
      return [
        'Chấm lại CV',
        'CV chưa có điểm nên chưa gửi thư hoặc hẹn lịch được. Lý do nằm ở thẻ Tổng quan.',
      ];
    case 'approve':
      return [
        'Duyệt kết quả CV',
        'Xem bằng chứng trước. Duyệt xong mới hẹn lịch hoặc gửi thư được.',
      ];
    default:
      return ['Hẹn phỏng vấn hoặc phản hồi', 'HR đã duyệt kết quả CV.'];
  }
}

export default function NextStep({
  candidate,
  state,
  test,
  run,
  isHr,
  busy,
  slot,
  changed,
  onReject,
  onRescore,
  onEvidence,
  onNext,
}: {
  candidate: Candidate;
  state: Situation;
  test?: ExamResult;
  run?: EvaluationHistory;
  isHr: boolean;
  busy: boolean;
  /** A time already picked in the calendar. */
  slot?: string;
  changed: () => void;
  onReject: () => void;
  onRescore: () => void;
  onEvidence: () => void;
  onNext?: () => void;
}) {
  const { showToast } = useToastStore();
  const [approving, setApproving] = useState(false);
  const [title, text] = copy(state, candidate, test);
  const meeting = meetingOf(candidate);
  const mails = deliveries(run).filter((e) => e.data.status !== 'SENT');
  const meet =
    meeting?.googleMeetUrl && /^https:\/\//i.test(meeting.googleMeetUrl)
      ? meeting.googleMeetUrl
      : '';
  const canReject =
    ['held', 'ready', 'awaitingTest'].includes(state) ||
    (state === 'test' && test?.state === 'MISSED');
  const rejectBlock = turnDownBlock(state, candidate, test);
  // A person never tested can still be turned down once the CV is approved.
  const mayApprove =
    !profile(candidate)?.evaluation ||
    profile(candidate)?.evaluation?.approvalStatus !== 'APPROVED';
  const showApprove =
    candidate.matchScore != null &&
    mayApprove &&
    (state === 'approve' || (canReject && state !== 'ready'));

  async function approve() {
    const id = profile(candidate)?.evaluation?.id || run?.id;
    if (!id) return;
    setApproving(true);
    try {
      await approveEvaluation(id);
      showToast({ type: 'success', title: 'Đã duyệt kết quả CV' });
      changed();
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Chưa duyệt được',
        message: reason(error, 'Hồ sơ có thể vừa được chấm lại. Hãy thử lại.'),
      });
    } finally {
      setApproving(false);
    }
  }

  return (
    <aside className="uc-next" aria-label="Việc cần làm">
      <h3>{title}</h3>
      <p>{text}</p>
      {mails.map((e) => (
        <p key={e.id} role="status" className="uc-next-mail">
          {deliveryText(e)}
        </p>
      ))}
      {state === 'upcoming' && (
        <>
          {meet && (
            <a
              className="uc-btn uc-primary"
              href={meet}
              target="_blank"
              rel="noreferrer"
            >
              <Video size={16} aria-hidden /> Vào Google Meet
            </a>
          )}
          {meet && (
            <button
              className="uc-btn"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(meet)
                  .then(() =>
                    showToast({ type: 'success', title: 'Đã sao chép link' }),
                  )
              }
            >
              <Copy size={16} aria-hidden /> Sao chép link
            </button>
          )}
          {meeting?.googleCalendarHtmlLink && (
            <a
              className="uc-btn"
              href={meeting.googleCalendarHtmlLink}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={16} aria-hidden /> Mở Google Calendar
            </a>
          )}
        </>
      )}
      {state === 'test' && (
        <TestActions
          key={test!.attemptId + test!.state}
          result={test!}
          slot={slot}
          changed={changed}
        />
      )}
      {state === 'closed' && test?.autoClosed && <TestActions result={test} changed={changed} />}
      {state === 'awaitingTest' && (
        <Action
          main
          title="Mời thi"
          send={(body) =>
            api.post(`/assessment/candidates/${candidate.id}/attempts`, body)
          }
          done={changed}
        />
      )}
      {(state === 'unscored' ||
        (state === 'awaitingTest' && candidate.matchScore == null)) && (
        <button
          className={'uc-btn ' + (state === 'unscored' ? 'uc-primary' : '')}
          disabled={busy}
          onClick={onRescore}
        >
          Chấm lại CV
        </button>
      )}
      {showApprove &&
        (isHr ? (
          <button
            className={'uc-btn ' + (state === 'approve' ? 'uc-primary' : '')}
            disabled={busy || approving}
            onClick={approve}
          >
            {approving ? 'Đang lưu…' : 'Duyệt kết quả CV'}
          </button>
        ) : (
          <p>Cần tài khoản HR để duyệt kết quả CV.</p>
        ))}
      {state === 'approve' && (
        <button className="uc-btn" onClick={onEvidence}>
          Xem bằng chứng
        </button>
      )}
      {state === 'ready' && (
        <Schedule candidate={candidate} slot={slot} changed={changed} />
      )}
      {canReject &&
        (rejectBlock ? (
          <p>Chưa từ chối được: {rejectBlock}</p>
        ) : (
          <button
            className={'uc-btn ' + (state === 'held' ? 'uc-primary' : '')}
            disabled={busy}
            onClick={onReject}
          >
            Từ chối và gửi thư
          </button>
        ))}
      {onNext && (
        <button className="uc-next-link" onClick={onNext}>
          Sang ứng viên kế tiếp
        </button>
      )}
    </aside>
  );
}

function Schedule({
  candidate,
  slot = '',
  changed,
}: {
  candidate: Candidate;
  slot?: string;
  changed: () => void;
}) {
  const [start, setStart] = useState(slot);
  const [interviewer, setInterviewer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      aria-label="Hẹn lịch phỏng vấn"
      onSubmit={async (e) => {
        e.preventDefault();
        const date = new Date(start + ':00+07:00');
        if (!(date.getTime() > Date.now())) {
          setError('Vui lòng chọn thời gian trong tương lai.');
          return;
        }
        setBusy(true);
        setError('');
        try {
          const result = await scheduleCandidateInterview(
            candidate.id,
            'ONLINE',
            { start: date.toISOString(), interviewer: interviewer.trim() },
          );
          if (result.success) changed();
          else setError(result.message || 'Chưa gửi được lịch.');
        } catch (err) {
          setError(reason(err, 'Chưa gửi được lịch. Hãy thử lại.'));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Bắt đầu (giờ Việt Nam, 60 phút)
        <input
          type="datetime-local"
          required
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>
      <label>
        Email người phỏng vấn
        <input
          type="email"
          required
          value={interviewer}
          onChange={(e) => setInterviewer(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <button className="uc-btn uc-primary" disabled={busy}>
        {busy ? 'Đang gửi…' : 'Kiểm tra lịch và gửi thư mời'}
      </button>
      <p>
        Lịch trống thì hệ thống tạo Meet và gửi thư mời tới {candidate.email}.
        Người phỏng vấn cần chia sẻ quyền xem lịch bận với tài khoản tuyển dụng.
      </p>
    </form>
  );
}
