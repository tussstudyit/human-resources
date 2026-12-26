'use client';
import { useEffect, useState } from 'react';
import { mailState } from '@/components/assessment/AttemptReview';
import { showTime } from '@/components/assessment/shared';
import { fetchCandidateCvBlob } from '@/lib/api/recruitment';
import type { ExamResult } from '@/types/assessment';
import type { Candidate, EvaluationHistory } from '@/types/recruitment';
import { ScoringTimeline } from './ScoringTimeline';
import { reasons } from './assessmentCopy';
import { deliveryText } from './profileState';
import { profile } from './stage';

export function CvTab({ id }: { id: string }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let made = '';
    fetchCandidateCvBlob(id)
      .then((blob) => {
        if (!active) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  if (failed)
    return (
      <p>
        Chưa mở được bản xem trước. Bấm “Tải CV” trong menu Thao tác khác để
        xem trên máy.
      </p>
    );
  return url ? (
    <iframe
      src={`${url}#toolbar=0&navpanes=0&view=FitH`}
      title="CV của ứng viên"
      className="uc-cv"
    />
  ) : (
    <p role="status">Đang mở CV…</p>
  );
}

export function OverviewTab({
  candidate,
  test,
  run,
  onTest,
  onRescore,
  busy,
}: {
  candidate: Candidate;
  test?: ExamResult;
  run?: EvaluationHistory;
  onTest: () => void;
  onRescore: () => void;
  busy: boolean;
}) {
  const data = profile(candidate);
  const pending = candidate.aiStatus === 'PENDING';
  const score = candidate.matchScore;
  const codes = run?.report?.reviewReasons?.length
    ? run.report.reviewReasons
    : [run?.errorCode];
  const why = codes.flatMap((c) => (c ? [reasons[c] || c] : []));
  const application = data?.application;
  const slot = data?.interviewSchedule;
  const pool = data?.talentPool;
  const warned = test?.monitoring && test.monitoring.level !== 'CLEAR';
  // Only while a mail still matters: nobody has taken the test yet.
  const lost =
    test &&
    ['WAITING', 'OPEN', 'MISSED'].includes(test.state) &&
    (test.notice?.status === 'FAILED' || test.notice?.status === 'UNKNOWN')
      ? test.notice
      : null;
  return (
    <>
      <div className="uc-scores">
        <div>
          Điểm CV
          <strong>
            {pending ? 'Đang chấm' : score == null ? 'Chưa có' : score}
          </strong>
          {score != null && !pending && (
            <>
              <span className="uc-bar">
                <i style={{ width: score + '%' }} />
              </span>
              <small>trên 100</small>
            </>
          )}
        </div>
        <div>
          Bài thi
          <strong>
            {test?.score == null
              ? 'Chưa có'
              : `${test.score}/${test.questionCount}`}
          </strong>
          {test?.score != null ? (
            <>
              <span className="uc-bar" data-low={!test.passed}>
                <i style={{ width: (100 * test.score) / test.questionCount! + '%' }} />
                <u
                  style={{ left: (100 * test.needed!) / test.questionCount! + '%' }}
                />
              </span>
              <small>
                {test.passed ? 'Đủ điểm đạt' : 'Dưới điểm đạt'}, cần{' '}
                {test.needed} câu
              </small>
            </>
          ) : (
            <small>
              {test ? 'Ứng viên chưa nộp bài' : 'Chưa được mời thi'}
            </small>
          )}
        </div>
      </div>
      {pending && <ScoringTimeline candidate={candidate} run={run} expanded />}
      {lost && (
        <div className="uc-warn">
          <b>Thư mời thi {mailState(lost)}.</b>{' '}
          <button onClick={onTest}>Xem thư</button>
        </div>
      )}
      {test?.supportAt && (
        <div className="uc-warn">
          <b>Ứng viên cần hỗ trợ khi thi.</b>{' '}
          <button onClick={onTest}>Xem nội dung</button>
        </div>
      )}
      {warned && (
        <div className="uc-warn">
          <b>
            Giám sát:{' '}
            {test.monitoring!.level === 'REVIEW' ? 'cần xem' : 'cần xem kỹ'}.
          </b>{' '}
          {test.monitoring!.reasons.map((r) => r.text).join(' ')} Đây không phải
          bằng chứng gian lận. <button onClick={onTest}>Xem chi tiết</button>
        </div>
      )}
      {!pending && score == null && (
        <div className="uc-warn">
          <b>CV chưa có điểm.</b> {why.join(' ')}{' '}
          <button disabled={busy} onClick={onRescore}>
            Chấm lại ngay
          </button>
        </div>
      )}
      {!pending && score != null && why.length > 0 && (
        <div className="uc-warn">
          <b>Cần kiểm tra ở phần CV.</b> {why.join(' ')}
        </div>
      )}
      {!pending && (
        <section>
          <h4>Tóm tắt</h4>
          <p>
            {candidate.summary ||
              'Chưa có tóm tắt từ AI. Mở thẻ CV để đọc bản gốc.'}
          </p>
        </section>
      )}
      {(application?.salaryExpectation || application?.coverNote) && (
        <section>
          <h4>Ứng viên viết</h4>
          {application.salaryExpectation && (
            <p>Mức lương mong muốn: {application.salaryExpectation}</p>
          )}
          {application.coverNote && (
            <p className="whitespace-pre-wrap">{application.coverNote}</p>
          )}
        </section>
      )}
      {slot && (
        <section>
          <h4>Lịch phỏng vấn</h4>
          {slot.time && <p>{showTime(slot.time)} (giờ Việt Nam)</p>}
          {slot.interviewer && (
            <p>
              Người phỏng vấn: {slot.interviewer.name} ({slot.interviewer.role}
              ), {slot.interviewer.email}
            </p>
          )}
          {slot.miniCodeChallenge && (
            <p>
              Đề bài thảo luận: <b>{slot.miniCodeChallenge.title}</b>.{' '}
              {slot.miniCodeChallenge.taskDescription}
            </p>
          )}
        </section>
      )}
      {pool?.tier && (
        <section>
          <h4>Kho nhân tài</h4>
          <p>
            {pool.scenario === 'TOP_TALENT'
              ? 'Ứng viên tiềm năng'
              : pool.scenario === 'POST_INTERVIEW'
                ? 'Lưu trữ sau phỏng vấn'
                : 'Lưu trữ vòng hồ sơ'}
            {(pool.detailedTalentTag || pool.tag) &&
              ` · ${pool.detailedTalentTag || pool.tag}`}
          </p>
          {pool.archivedAt && <p>Lưu lúc {showTime(pool.archivedAt)}.</p>}
          {pool.reEngagementDate && (
            <p>
              Liên hệ lại từ{' '}
              {new Date(pool.reEngagementDate).toLocaleDateString('vi-VN')}.
            </p>
          )}
          {pool.emailSent && <p>Đã gửi thư thông báo cho ứng viên.</p>}
        </section>
      )}
    </>
  );
}

/** What the CV report holds next to the scores with their evidence. */
export function CvExtras({ candidate }: { candidate: Candidate }) {
  const data = profile(candidate);
  const skills = Array.isArray(candidate.parsedSkillsJson)
    ? candidate.parsedSkillsJson
    : (data?.skills ?? []);
  const pay = data?.salaryBenchmark;
  return (
    <>
      <section>
        <h4>Kỹ năng đọc được từ CV ({skills.length})</h4>
        {skills.length ? (
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s, i) => (
              <span key={i} className="uc-chip">
                {s}
              </span>
            ))}
          </div>
        ) : (
          <p>Chưa đọc được kỹ năng nào.</p>
        )}
      </section>
      {(data?.practicalProjectScore !== undefined ||
        !!data?.practicalProjectHighlights?.length) && (
        <section>
          <h4>Dự án thực tế</h4>
          {data.practicalProjectScore !== undefined && (
            <p>{data.practicalProjectScore}/100 điểm</p>
          )}
          <ul className="list-disc pl-5">
            {data.practicalProjectHighlights?.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </section>
      )}
      {pay && (
        <section>
          <h4>Mức lương AI ước tính</h4>
          <p>
            {pay.formatted || `${pay.minSalary} - ${pay.maxSalary} VND`}, cấp
            bậc {pay.level || 'Chuyên viên'}
          </p>
        </section>
      )}
    </>
  );
}

const runs: Record<string, string> = {
  DONE: 'Chấm CV xong',
  NEEDS_REVIEW: 'Chấm CV xong, cần HR xem',
  FAILED: 'Chấm CV lỗi',
};
export function HistoryTab({
  candidate,
  test,
  history,
}: {
  candidate: Candidate;
  test?: ExamResult;
  history: EvaluationHistory[];
}) {
  const rows = [
    { at: candidate.createdAt, text: 'Nộp CV' },
    ...history.flatMap((run) => [
      {
        at: run.finishedAt || run.createdAt,
        text:
          (runs[run.status] || 'Đang chấm CV') +
          (run.report?.matchScore != null
            ? `: ${run.report.matchScore}/100`
            : ''),
      },
      ...run.events.flatMap((e) =>
        e.type === 'HR_APPROVED'
          ? [{ at: e.createdAt, text: 'HR duyệt kết quả' }]
          : e.type.startsWith('DELIVERY')
            ? [{ at: e.createdAt, text: deliveryText(e) }]
            : [],
      ),
    ]),
    ...(test?.submittedAt
      ? [
          {
            at: test.submittedAt,
            text: `Nộp bài thi: ${test.score}/${test.questionCount} câu đúng`,
          },
        ]
      : []),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <>
      <ol className="uc-log">
        {rows.map((r, i) => (
          <li key={i}>
            <time dateTime={r.at}>{showTime(r.at)}</time>
            <span>{r.text}</span>
          </li>
        ))}
      </ol>
      <ScoringTimeline candidate={candidate} run={history[0]} />
      <p className="uc-muted">Mã hồ sơ: {candidate.id}</p>
    </>
  );
}
