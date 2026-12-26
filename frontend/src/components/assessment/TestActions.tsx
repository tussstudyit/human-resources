'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Decision, ExamResult } from '@/types/assessment';
import { Action } from './AttemptReview';
import { field, primary, reason, secondary } from './shared';

export function SkillScores({ result: r }: { result: ExamResult }) {
  return (
    <ul aria-label="Điểm theo kỹ năng" className="space-y-2">
      {r.skillScores.map((s) => (
        <li key={s.skill}>
          <span className="flex justify-between">
            <span>{s.skill}</span>
            <span className="tabular-nums">
              {s.correct}/{s.total}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="mt-1 block h-2 overflow-hidden rounded-full bg-slate-200"
          >
            <span
              className="block h-full bg-rose-700"
              style={{ width: `${(100 * s.correct) / s.total}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What HR can do with a test now. The results table and the profile share it. */
export default function TestActions({
  result: r,
  slot,
  changed,
}: {
  result: ExamResult;
  /** A time already picked in the calendar. */
  slot?: string;
  changed: () => void;
}) {
  const [note, setNote] = useState('');
  const id = r.attemptId;
  const decide =
    (decision: Decision, notify = false) =>
    async (body: object) => {
      const { data } = await api.post<{
        mail: { success: boolean; message: string } | null;
      }>(`/assessment/attempts/${id}/decision`, {
        ...body,
        decision,
        notify,
      });
      setNote(
        !data.mail
          ? 'Đã ghi quyết định.'
          : data.mail.success
            ? 'Đã ghi quyết định và chuyển yêu cầu gửi thư.'
            : 'Đã ghi quyết định nhưng chưa gửi được thư: ' + data.mail.message,
      );
    };
  const change = (action: string) => (body: object) =>
    api.post(`/assessment/attempts/${id}/changes`, { action, ...body });
  const retake = (
    <Action
      title="Cho thi lại"
      send={(body) =>
        api.post(`/assessment/candidates/${r.candidateId}/attempts`, body)
      }
      done={changed}
    />
  );
  const sending =
    !!r.mail && ['PENDING', 'PROCESSING', 'UNKNOWN'].includes(r.mail.status);
  const failed = (r.group === 'FAILED' || (r.todo === 'REVIEW' && !r.passed)) && !r.closed && !sending;
  return (
    <div className="space-y-2">
      {note && (
        <p role="status" className="rounded-lg bg-slate-50 p-2">
          {note}
        </p>
      )}
      {r.todo === 'REVIEW' && r.passed && (
        <Action
          main
          title="Chấp nhận kết quả"
          optional
          note="Bạn đã xem các cảnh báo và chấp nhận điểm này. Chưa có thư nào được gửi."
          send={decide('ACCEPTED')}
          done={changed}
        />
      )}
      {r.todo === 'INTERVIEW' && (
        <Invite attemptId={id!} slot={slot} done={changed} />
      )}
      {failed && (
        <>
          <Action
            main
            title={
              r.decision === 'NOT_PASSED'
                ? 'Gửi thư kết quả'
                : 'Xác nhận không đạt và gửi thư'
            }
            optional
            note={`Hệ thống sẽ gửi thư báo kết quả tới ${r.email}. Thư đã gửi thì không thu hồi được.`}
            send={decide('NOT_PASSED', true)}
            done={changed}
          />
          <Action
            title="Vẫn mời phỏng vấn"
            note="Ứng viên chuyển sang mục Đạt để bạn chọn lịch. Chưa có thư nào được gửi."
            send={decide('INVITE_ANYWAY')}
            done={changed}
          />
        </>
      )}
      {((r.todo === 'REVIEW' && r.passed) || r.todo === 'INTERVIEW') && (
        <Action
          title="Xác nhận không đạt"
          note="Chưa gửi thư. Bạn gửi thư kết quả ở bước sau."
          send={decide('NOT_PASSED')}
          done={changed}
        />
      )}
      {r.state === 'SUBMITTED' &&
        !r.closed &&
        !sending &&
        r.group !== 'INTERVIEW' &&
        retake}
      {r.state === 'WAITING' && (
        <Action title="Mở sớm" send={change('OPEN_NOW')} done={changed} />
      )}
      {r.state === 'OPEN' && (
        <Remind
          attemptId={id!}
          done={(text) => {
            setNote(text);
            changed();
          }}
        />
      )}
      {(r.state === 'OPEN' || r.state === 'MISSED') &&
        (!r.closed || r.autoClosed) && (
        <Action
          title={r.autoClosed ? 'Gia hạn và mở lại hồ sơ' : 'Gia hạn'}
          note={r.autoClosed ? reopenNote(r) : undefined}
          extra="closesAt"
          send={change('EXTEND')}
          done={changed}
        />
      )}
      {r.state === 'IN_PROGRESS' && (
        <Action
          title="Cộng giờ"
          extra="minutes"
          send={change('ADD_TIME')}
          done={changed}
        />
      )}
    </div>
  );
}

function reopenNote(r: ExamResult) {
  return r.notice?.kind === 'EXPIRED' && r.notice.status === 'SENT'
    ? 'Ứng viên đã nhận thư báo đóng hồ sơ. Mở lại xong, hãy bấm Gửi thư nhắc để báo hạn mới.'
    : 'Thư báo đóng hồ sơ sẽ không gửi nữa nếu chưa đi. Mở lại xong, hãy bấm Gửi thư nhắc để báo hạn mới.';
}

function Remind({
  attemptId,
  done,
}: {
  attemptId: string;
  done: (note: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <button
        className={secondary + ' mr-2'}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const { data } = await api.post<{ detail: string }>(
              `/assessment/attempts/${attemptId}/remind`,
            );
            done(
              data.detail === 'NOT_CONFIGURED'
                ? 'Đã ghi yêu cầu nhắc, nhưng hệ thống chưa cấu hình gửi thư bài thi.'
                : 'Thư nhắc sẽ được gửi trong ít phút.',
            );
          } catch (e) {
            setError(reason(e, 'Chưa nhắc được. Hãy thử lại.'));
          } finally {
            setBusy(false);
          }
        }}
      >
        Gửi thư nhắc
      </button>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </>
  );
}

/** The existing interview mail and calendar, started by one button. */
function Invite({
  attemptId,
  slot = '',
  done,
}: {
  attemptId: string;
  slot?: string;
  done: () => void;
}) {
  const [start, setStart] = useState(slot);
  const [interviewer, setInterviewer] = useState('');
  const [interviewType, setType] = useState('ONLINE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      aria-label="Gửi lịch phỏng vấn"
      className="space-y-3 rounded-lg border border-slate-200 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          const { data } = await api.post<{
            mail: { success: boolean; message: string };
          }>(`/assessment/attempts/${attemptId}/interview`, {
            // The box has no zone; HR means Vietnam time.
            start: new Date(start + ':00+07:00').toISOString(),
            interviewer: interviewer.trim(),
            interviewType,
          });
          if (!data.mail.success) setError(data.mail.message);
          done();
        } catch (err) {
          setError(reason(err, 'Chưa gửi được lịch. Hãy thử lại.'));
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="block space-y-1">
        <span className="font-medium">Giờ phỏng vấn (giờ Việt Nam)</span>
        <input
          type="datetime-local"
          required
          className={field}
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Email người phỏng vấn</span>
        <input
          type="email"
          required
          className={field}
          value={interviewer}
          onChange={(e) => setInterviewer(e.target.value)}
        />
      </label>
      <label className="block space-y-1">
        <span className="font-medium">Hình thức</span>
        <select
          className={field}
          value={interviewType}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="ONLINE">Trực tuyến</option>
          <option value="OFFLINE">Tại văn phòng</option>
        </select>
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <button className={primary} disabled={busy}>
        {busy ? 'Đang gửi…' : 'Gửi lịch phỏng vấn'}
      </button>
    </form>
  );
}
