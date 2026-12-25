import type { ExamOverview } from '@/types/assessment';
import ExamLink from './ExamLink';
import { examPaths } from './routes';
import { card } from './shared';

const steps = [
  ['applied', 'Nộp CV'],
  ['invited', 'Đã gửi thư mời thi'],
  ['submitted', 'Đã thi xong'],
  ['passed', 'Đủ điểm đạt'],
  ['interview', 'Đã hẹn phỏng vấn'],
] as const;
const lists = [
  [
    'Ứng viên đang chờ bạn',
    [
      [
        'review',
        'Đạt nhưng có cảnh báo, cần xem lại',
        examPaths.results + '?viec=REVIEW',
      ],
      [
        'interview',
        'Đạt, chờ hẹn phỏng vấn',
        examPaths.results + '?viec=INTERVIEW',
      ],
      [
        'confirm',
        'Dưới điểm đạt, chờ xác nhận',
        examPaths.results + '?viec=CONFIRM',
      ],
    ],
  ],
  [
    'Đề thi và câu hỏi',
    [
      ['shortJobs', 'Đề thi thiếu câu hỏi', examPaths.jobs + '?loc=thieu'],
      [
        'drafts',
        'Câu nháp chờ duyệt',
        examPaths.questions + '?trang-thai=DRAFT',
      ],
    ],
  ],
] as const;

export default function Todo({ overview }: { overview: ExamOverview }) {
  return (
    <div className="space-y-4">
      <section aria-label="7 ngày qua" className={card}>
        <h2 className="text-base font-bold">Hồ sơ nộp trong 7 ngày qua</h2>
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {steps.map(([key, label], i) => (
            <li key={key} className="rounded-lg bg-slate-50 p-3">
              <span className="block text-2xl font-bold tabular-nums">
                {overview.steps[key]}
              </span>
              <span className="text-slate-600">
                {i + 1}. {label}
              </span>
            </li>
          ))}
        </ol>
      </section>
      {lists.map(([title, items]) => (
        <section key={title} aria-label={title} className={card}>
          <h2 className="text-base font-bold">{title}</h2>
          <ul className="divide-y divide-slate-200">
            {items.map(([key, label, href]) => {
              const count = overview.todo[key];
              return (
                <li key={key} className="flex items-center gap-3 py-3">
                  <span
                    className={
                      'w-10 text-center text-lg font-bold tabular-nums ' +
                      (count ? 'text-rose-700' : 'text-slate-500')
                    }
                  >
                    {count}
                  </span>
                  <span className="min-w-0 flex-1">{label}</span>
                  {count > 0 && (
                    <ExamLink
                      href={href}
                      aria-label={'Mở: ' + label}
                      className="font-semibold text-rose-700 underline"
                    >
                      Mở
                    </ExamLink>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
