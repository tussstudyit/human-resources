'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type {
  Decision,
  ExamResult,
  ResultGroup,
  ResultTodo,
} from '@/types/assessment';
import { Action, mailState } from './AttemptReview';
import ExamLink from './ExamLink';
import { examPaths } from './routes';
import { card, field, primary, reason, secondary, showTime } from './shared';

const groups: [ResultGroup, string][] = [
  ['REVIEW', 'Cần xem lại'],
  ['PASSED', 'Đạt'],
  ['FAILED', 'Chưa đạt'],
  ['UNFINISHED', 'Chưa thi xong'],
  ['INTERVIEW', 'Đã hẹn'],
];
const todos: Record<ResultTodo, string> = {
  REVIEW: 'Cần bạn xem cảnh báo',
  INTERVIEW: 'Chờ hẹn phỏng vấn',
  CONFIRM: 'Chờ xác nhận không đạt',
};
const states: Record<ExamResult['state'], string> = {
  AWAITING_CV: 'Chờ chấm CV xong để mời',
  WAITING: 'Đã mời, chưa tới ngày mở',
  OPEN: 'Đang mở, chưa vào thi',
  MISSED: 'Quá hạn, không vào thi',
  IN_PROGRESS: 'Đang làm bài',
  SUBMITTED: 'Đã nộp',
};
const warnings = {
  CLEAR: 'Không đáng ngại',
  REVIEW: 'Cần xem',
  CLOSE_REVIEW: 'Cần xem kỹ',
} as const;
const decisions: Record<Decision, string> = {
  ACCEPTED: 'HR đã chấp nhận kết quả',
  NOT_PASSED: 'HR đã xác nhận không đạt',
  INVITE_ANYWAY: 'HR vẫn mời phỏng vấn',
};

/** What happens to this person now, in one line. */
function standing(r: ExamResult) {
  if (r.closed === 'REJECTED') return 'Đã gửi thư kết quả';
  if (r.closed) return 'Đã lưu kho nhân tài';
  if (r.interviewAt) return 'Phỏng vấn lúc ' + showTime(r.interviewAt);
  if (r.mail?.status === 'PENDING' || r.mail?.status === 'PROCESSING')
    return r.mail.kind === 'INTERVIEW'
      ? 'Đang gửi thư mời phỏng vấn'
      : 'Đang gửi thư kết quả';
  if (r.mail?.status === 'UNKNOWN') return 'Chưa rõ thư đã gửi hay chưa';
  if (r.todo) return todos[r.todo];
  if (r.decision) return decisions[r.decision];
  return states[r.state];
}
/** The newest mail about a test nobody took yet, when it may not have arrived. */
const mailProblem = (r: ExamResult) =>
  !r.closed &&
  ['WAITING', 'OPEN', 'MISSED'].includes(r.state) &&
  (r.notice?.status === 'FAILED' || r.notice?.status === 'UNKNOWN')
    ? r.notice
    : null;

/** Says so in the row. Sending again stays in the profile, next to the mail. */
function MailProblem({
  result: r,
  open,
}: {
  result: ExamResult;
  open: () => void;
}) {
  const notice = mailProblem(r);
  if (!notice) return null;
  return (
    <div className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-950">
      Thư gần nhất: {mailState(notice)}.{' '}
      <button
        className="font-semibold text-rose-700 underline"
        aria-label={'Mở hồ sơ của ' + r.name + ' để xem thư'}
        onClick={open}
      >
        {/* After the deadline a mail is only sent once HR gives more time. */}
        {r.state === 'MISSED' ? 'Mở hồ sơ' : 'Mở hồ sơ để gửi lại'}
      </button>
    </div>
  );
}
const points = (r: ExamResult) =>
  r.score === null
    ? '—'
    : `${r.score}/${r.questionCount} (${Math.round((100 * r.score) / r.questionCount!)}%)`;

export default function Results({
  todo,
  group,
  version,
  changed,
  openCandidate,
}: {
  /** Filters from the address: a kind of work, or a group. */
  todo: string;
  group: string;
  version: number;
  changed: () => void;
  openCandidate: (id: string) => void;
}) {
  const [rows, setRows] = useState<ExamResult[]>();
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [job, setJob] = useState('');
  const [picked, setPicked] = useState('');
  useEffect(() => {
    const ctrl = new AbortController();
    api
      .get<ExamResult[]>('/assessment/results', { signal: ctrl.signal })
      .then(({ data }) => {
        if (ctrl.signal.aborted) return;
        setRows(data);
        setError('');
      })
      .catch((e) => {
        if (!ctrl.signal.aborted)
          setError(reason(e, 'Không tải được kết quả thi.'));
      });
    return () => ctrl.abort();
  }, [version]);

  const q = query.trim().toLowerCase();
  const inJob = (rows ?? []).filter(
    (r) =>
      (!job || r.jobId === job) &&
      (!q || r.name.toLowerCase().includes(q) || r.email.includes(q)),
  );
  const shown = inJob.filter(
    (r) => (!group || r.group === group) && (!todo || r.todo === todo),
  );
  const person = shown.find((r) => r.candidateId === picked);
  const jobs = [...new Map(rows?.map((r) => [r.jobId, r.jobTitle]))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <ExamLink
          href={examPaths.results}
          aria-current={!group && !todo ? 'true' : undefined}
          className={!group && !todo ? primary : secondary}
        >
          Tất cả ({inJob.length})
        </ExamLink>
        {groups.map(([key, label]) => (
          <ExamLink
            key={key}
            href={`${examPaths.results}?nhom=${key}`}
            aria-current={group === key ? 'true' : undefined}
            className={group === key ? primary : secondary}
          >
            {label} ({inJob.filter((r) => r.group === key).length})
          </ExamLink>
        ))}
      </div>
      {todo in todos && (
        <p className="text-sm">
          Đang lọc: <b>{todos[todo as ResultTodo]}</b> ({shown.length}).
        </p>
      )}
      <div className="flex flex-wrap gap-2 text-sm">
        <input
          type="search"
          aria-label="Tìm ứng viên đã mời thi"
          placeholder="Tên hoặc email"
          className={field + ' max-w-60'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Lọc theo tin tuyển dụng"
          className={field + ' max-w-72'}
          value={job}
          onChange={(e) => setJob(e.target.value)}
        >
          <option value="">Mọi tin tuyển dụng</option>
          {jobs.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {!rows && !error && <p role="status">Đang tải…</p>}
      {rows && !shown.length && (
        <p className={card}>
          {rows.length
            ? 'Không có ứng viên nào ở mục này.'
            : 'Chưa có ứng viên nào được mời thi.'}
        </p>
      )}
      {shown.length > 0 && (
        <div
          className={
            'grid items-start gap-4 ' +
            (person ? 'xl:grid-cols-[minmax(0,1fr)_24rem]' : '')
          }
        >
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white text-sm text-slate-900">
            <table className="w-full text-left">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-3 font-medium">Ứng viên</th>
                  <th className="hidden p-3 font-medium md:table-cell">
                    Điểm CV
                  </th>
                  <th className="p-3 font-medium">Bài thi</th>
                  <th className="hidden p-3 font-medium md:table-cell">
                    Giám sát
                  </th>
                  <th className="hidden p-3 font-medium sm:table-cell">
                    Tình trạng
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {shown.map((r) => (
                  <tr
                    key={r.candidateId}
                    className={
                      r.candidateId === picked ? 'bg-rose-50' : undefined
                    }
                  >
                    <td className="p-3">
                      <button
                        className="text-left font-semibold text-rose-700 underline"
                        aria-expanded={r.candidateId === picked}
                        onClick={() =>
                          setPicked(
                            r.candidateId === picked ? '' : r.candidateId,
                          )
                        }
                      >
                        {r.name}
                      </button>
                      <span className="block text-slate-600">{r.jobTitle}</span>
                      <div className="sm:hidden">
                        {standing(r)}
                        <MailProblem
                          result={r}
                          open={() => openCandidate(r.candidateId)}
                        />
                      </div>
                    </td>
                    <td className="hidden p-3 tabular-nums md:table-cell">
                      {r.cvScore ?? 'Chưa có'}
                    </td>
                    <td className="p-3 whitespace-nowrap tabular-nums">
                      {points(r)}
                    </td>
                    <td className="hidden p-3 md:table-cell">
                      {r.monitoring ? warnings[r.monitoring.level] : '—'}
                    </td>
                    <td className="hidden p-3 sm:table-cell">
                      {standing(r)}
                      <MailProblem
                        result={r}
                        open={() => openCandidate(r.candidateId)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {person && (
            <Detail
              key={person.candidateId + person.attemptId}
              result={person}
              changed={changed}
              open={() => openCandidate(person.candidateId)}
              close={() => setPicked('')}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Detail({
  result: r,
  changed,
  open,
  close,
}: {
  result: ExamResult;
  changed: () => void;
  open: () => void;
  close: () => void;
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
    <section
      aria-label={'Kết quả của ' + r.name}
      className={card + ' order-first xl:order-none'}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">{r.name}</h2>
          <p className="text-slate-600">{r.jobTitle}</p>
        </div>
        <button
          className="font-semibold text-slate-700 underline"
          onClick={close}
        >
          Đóng
        </button>
      </div>
      <p>{standing(r)}</p>
      {r.decision && r.todo && <p>{decisions[r.decision]}.</p>}
      {note && (
        <p role="status" className="rounded-lg bg-slate-50 p-2">
          {note}
        </p>
      )}
      {r.score !== null ? (
        <>
          <p>
            <b className="text-lg">Đúng {points(r)}</b>
            <span className="block text-slate-600">
              {r.passed ? 'Đủ' : 'Chưa đủ'} điểm đạt: cần {r.needed}/
              {r.questionCount} câu ({r.passPercent}%). Nộp lúc{' '}
              {showTime(r.submittedAt!)}.
            </span>
          </p>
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
        </>
      ) : (
        r.opensAt && (
          <p>
            Mở {showTime(r.opensAt)}, đóng {showTime(r.closesAt!)}.
            {r.notice && ` Thư gần nhất: ${mailState(r.notice)}.`}
          </p>
        )
      )}
      {r.supportAt && (
        <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
          Ứng viên đã gửi yêu cầu hỗ trợ. Xem nội dung trong hồ sơ chi tiết.
        </p>
      )}
      {r.monitoring && r.monitoring.level !== 'CLEAR' && (
        <div className="space-y-1 rounded-lg bg-amber-50 p-3 text-amber-950">
          <p>
            Giám sát: <b>{warnings[r.monitoring.level]}</b>
          </p>
          <ul className="list-disc pl-5">
            {r.monitoring.reasons.map((x) => (
              <li key={x.text}>{x.text}</li>
            ))}
          </ul>
          <p>Đây không phải bằng chứng gian lận và không làm đổi điểm.</p>
        </div>
      )}
      <button className={secondary} onClick={open}>
        Mở hồ sơ, dòng thời gian và ảnh
      </button>
      <div className="space-y-2">
        {r.todo === 'REVIEW' && r.passed && (
          <Action
            title="Chấp nhận kết quả"
            optional
            note="Bạn đã xem các cảnh báo và chấp nhận điểm này. Chưa có thư nào được gửi."
            send={decide('ACCEPTED')}
            done={changed}
          />
        )}
        {r.todo === 'INTERVIEW' && <Invite attemptId={id!} done={changed} />}
        {failed && (
          <>
            <Action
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
            note="Chưa gửi thư. Bạn gửi thư kết quả ở mục Chưa đạt."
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
        {(r.state === 'OPEN' || r.state === 'MISSED') && (
          <Action
            title="Gia hạn"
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
    </section>
  );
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
function Invite({ attemptId, done }: { attemptId: string; done: () => void }) {
  const [start, setStart] = useState('');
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
