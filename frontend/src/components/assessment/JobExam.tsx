'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type {
  BlueprintRow,
  Difficulty,
  JobAnalysis,
  JobLevel,
  JobTestConfig,
  JobTestRow,
  QuestionPage,
  Stock,
} from '@/types/assessment';
import ExamLink from './ExamLink';
import QuestionForm from './QuestionForm';
import { GenerationProgress, useGeneration } from './generation';
import { examPaths } from './routes';
import { card, field, levels, primary, reason, secondary } from './shared';

const jobLevels: Record<JobLevel, string> = {
  INTERN: 'Thực tập',
  FRESHER: 'Fresher',
  JUNIOR: 'Junior',
  MIDDLE: 'Middle',
  SENIOR: 'Senior',
  LEAD: 'Lead',
};
const difficulties = Object.keys(levels) as Difficulty[];
const numbers = [
  ['durationMinutes', 'Thời gian làm bài (phút)', 5, 180],
  ['openAfterDays', 'Mở sau khi mời (ngày)', 0, 30],
  ['closeAfterDays', 'Đóng cuối ngày thứ', 0, 60],
  ['passPercent', 'Điểm đạt (%)', 1, 100],
] as const;
type Settings = Pick<JobTestConfig, 'enabled' | (typeof numbers)[number][0]>;
const total = (row: Stock) => difficulties.reduce((sum, d) => sum + row[d], 0);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export default function JobExam({
  job,
  counts,
  changed,
}: {
  job: JobTestRow;
  counts: QuestionPage['counts'];
  changed: () => void;
}) {
  const [analysis, setAnalysis] = useState(job.analysis);
  const [rows, setRows] = useState<BlueprintRow[] | null>(
    job.test?.blueprint ?? null,
  );
  const [settings, setSettings] = useState<Settings>({
    enabled: job.test?.enabled ?? false,
    durationMinutes: job.test?.durationMinutes ?? 30,
    openAfterDays: job.test?.openAfterDays ?? 0,
    closeAfterDays: job.test?.closeAfterDays ?? 7,
    passPercent: job.test?.passPercent ?? 60,
  });
  const [level, setLevel] = useState<JobLevel>(job.analysis?.level ?? 'MIDDLE');
  const [size, setSize] = useState(job.test?.questionCount ?? 20);
  const [extra, setExtra] = useState('');
  const [adding, setAdding] = useState('');
  const [busy, setBusy] = useState<'' | 'analysis' | 'save' | 'split'>('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const { run, running, begin } = useGeneration(changed);

  const stock = (skill: string, status = 'APPROVED') => {
    const found: Stock = { EASY: 0, MEDIUM: 0, HARD: 0 };
    for (const c of counts)
      if (c.status === status && same(c.skill, skill))
        found[c.difficulty] += c.count;
    return found;
  };
  // An older test has only a list of skills, shared evenly.
  const old = !rows && job.test ? job.test : null;
  const used = (rows ?? []).filter((r) => total(r));
  const questionCount = old
    ? old.questionCount
    : used.reduce((sum, r) => sum + total(r), 0);
  const short = old
    ? job.state === 'SHORT'
    : used.some((r) => {
        const have = stock(r.skill);
        return difficulties.some((d) => have[d] < r[d]);
      });
  const needed = Math.ceil((questionCount * settings.passPercent) / 100);
  const touch = () => {
    setMessage('');
    setError('');
  };
  const setRow = (skill: string, next: Partial<BlueprintRow>) => {
    touch();
    setRows((list) =>
      (list ?? []).map((r) => (r.skill === skill ? { ...r, ...next } : r)),
    );
  };

  async function split(
    skills: { skill: string; required: boolean }[],
    at = level,
  ) {
    const { data } = await api.post<{ blueprint: BlueprintRow[] }>(
      '/assessment/blueprint',
      {
        skills: skills.map(({ skill, required }) => ({ skill, required })),
        count: size,
        level: at,
      },
    );
    setRows(data.blueprint);
  }
  async function work(kind: typeof busy, action: () => Promise<void>) {
    setBusy(kind);
    touch();
    try {
      await action();
    } catch (e) {
      setError(reason(e, 'Không thực hiện được. Hãy thử lại.'));
    } finally {
      setBusy('');
    }
  }
  const analyse = () =>
    work('analysis', async () => {
      const { data } = await api.post<{ analysis: JobAnalysis }>(
        `/assessment/jobs/${job.id}/analysis`,
      );
      const next = data.analysis;
      setAnalysis(next);
      setLevel(next.level);
      // Where the post accepts either skill, HR chooses which one to test.
      const clear = next.skills.filter((s) => !s.oneOf);
      if (!job.test && clear.length) {
        await split(clear, next.level);
        setMessage(
          'Đã đề xuất đề theo tin tuyển dụng. Hãy xem lại rồi bấm Lưu đề thi.',
        );
      } else
        setMessage(
          job.test
            ? 'Đã phân tích lại. Đề hiện tại chưa đổi; hãy so các kỹ năng rồi chỉnh nếu cần.'
            : 'Đã phân tích xong. Hãy chọn kỹ năng đưa vào đề.',
        );
      changed();
    });
  const save = () =>
    work('save', async () => {
      await api.put(`/assessment/jobs/${job.id}/test`, {
        ...settings,
        questionCount,
        skills: old ? old.skills : used.map((r) => r.skill),
        ...(!old && { blueprint: used }),
      });
      setMessage(
        settings.enabled
          ? 'Đã bật bài thi cho người nộp CV từ bây giờ.'
          : 'Đã lưu. Bài thi đang tắt.',
      );
      changed();
    });
  const include = (skill: string, required = true) => {
    touch();
    setExtra('');
    setRows((list) =>
      (list ?? []).some((r) => same(r.skill, skill))
        ? (list ?? []).map((r) =>
            same(r.skill, skill) && !total(r) ? { ...r, MEDIUM: 1 } : r,
          )
        : [...(list ?? []), { skill, required, EASY: 0, MEDIUM: 1, HARD: 0 }],
    );
  };

  const left = (analysis?.skills ?? []).filter(
    (s) => !(rows ?? []).some((r) => same(r.skill, s.skill)),
  );
  const dropped = (kind: string) =>
    (analysis?.dropped ?? []).filter((d) => d.reason === kind);
  // A part of a line that is listed whole says nothing new.
  const interview = dropped('SOFT').filter(
    (d, _i, all) =>
      !all.some(
        (o) =>
          o !== d && o.text.length > d.text.length && o.text.includes(d.text),
      ),
  );
  const outdated = analysis?.outdated || job.test?.outdated;
  return (
    <div className="space-y-4">
      <section aria-label="Kỹ năng trong tin" className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">{job.title}</h2>
          <button
            className={analysis && !outdated ? secondary : primary}
            disabled={!!busy}
            onClick={() => void analyse()}
          >
            {busy === 'analysis'
              ? 'AI đang đọc tin, khoảng một phút…'
              : analysis
                ? 'Phân tích lại tin'
                : 'AI phân tích tin'}
          </button>
        </div>
        {outdated && (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
            Tin tuyển dụng đã sửa sau lần phân tích gần nhất. Hãy phân tích lại
            và kiểm tra đề. Đề hiện tại chưa bị đổi.
          </p>
        )}
        {analysis?.method === 'RULES' && (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
            AI không trả lời được nên hệ thống tách kỹ năng bằng danh sách có
            sẵn. Kết quả có thể thiếu, hãy kiểm tra kỹ.
          </p>
        )}
        {dropped('INSTRUCTION').length > 0 && (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
            Đã bỏ qua câu trong tin giống lệnh cho AI:{' '}
            {dropped('INSTRUCTION')
              .map((d) => `“${d.text}”`)
              .join(', ')}
          </p>
        )}
        {old && (
          <p>
            Đề này chia đều {old.questionCount} câu cho: {old.skills.join(', ')}
            . Bấm “Chia lại số câu” để đặt số câu riêng cho từng kỹ năng.
          </p>
        )}
        {!rows && !old && (
          <p>
            {analysis
              ? 'Chọn kỹ năng bên dưới để lập đề.'
              : 'Tin này chưa có đề. AI sẽ đọc tin, liệt kê kỹ năng và đề xuất số câu.'}
          </p>
        )}
        {rows && (
          <ul className="divide-y divide-slate-200">
            {rows.map((row) => (
              <SkillRow
                key={row.skill}
                row={row}
                quote={
                  analysis?.skills.find((s) => same(s.skill, row.skill))?.quote
                }
                have={stock(row.skill)}
                drafts={stock(row.skill, 'DRAFT')}
                running={running}
                change={(next) => setRow(row.skill, next)}
                remove={() => {
                  touch();
                  setRows(rows.filter((r) => r !== row));
                }}
                draft={(want) =>
                  void work('', () =>
                    begin({
                      skills: [row.skill],
                      count: total(want),
                      difficulty: 'MIXED',
                      levels: want,
                    }),
                  )
                }
                add={() => setAdding(adding === row.skill ? '' : row.skill)}
              >
                {adding === row.skill && (
                  <QuestionForm
                    skills={[row.skill]}
                    saved={() => {
                      setAdding('');
                      changed();
                    }}
                    cancel={() => setAdding('')}
                  />
                )}
              </SkillRow>
            ))}
          </ul>
        )}
        {run && (running || run.status === 'FAILED') && (
          <GenerationProgress run={run} />
        )}
        {left.length > 0 && (
          <div className="space-y-2">
            <h3 className="font-semibold">Có trong tin, chưa đưa vào đề</h3>
            <ul className="space-y-2">
              {left.map((s) => (
                <li key={s.skill} className="flex flex-wrap items-center gap-2">
                  <button
                    className={secondary}
                    onClick={() => include(s.skill, s.required)}
                  >
                    Thêm {s.skill}
                  </button>
                  <span className="text-slate-600">
                    {s.oneOf && `Tin chấp nhận ${s.oneOf.join(' hoặc ')}. `}“
                    {s.quote}”
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {interview.length > 0 && (
          <div className="space-y-1">
            <h3 className="font-semibold">Để hỏi khi phỏng vấn</h3>
            <ul className="list-disc pl-5">
              {interview.map((d) => (
                <li key={d.text}>{d.text}</li>
              ))}
            </ul>
          </div>
        )}
        {dropped('NO_EVIDENCE').length > 0 && (
          <p className="text-slate-600">
            Đã loại vì tin không ghi:{' '}
            {dropped('NO_EVIDENCE')
              .map((d) => d.text)
              .join(', ')}
            .
          </p>
        )}
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (extra.trim()) include(extra.trim());
          }}
        >
          <label className="block space-y-1">
            <span>Thêm kỹ năng khác</span>
            <input
              className={field}
              maxLength={60}
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
            />
          </label>
          <button className={secondary}>Thêm</button>
        </form>
        {(old || rows?.length) && (
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3">
            <label className="block space-y-1">
              <span>Cấp bậc</span>
              <select
                className={field}
                value={level}
                onChange={(e) => setLevel(e.target.value as JobLevel)}
              >
                {Object.entries(jobLevels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block w-32 space-y-1">
              <span>Tổng số câu</span>
              <input
                type="number"
                className={field}
                min={5}
                max={60}
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              className={secondary}
              disabled={!!busy}
              onClick={() =>
                void work('split', () =>
                  split(
                    rows ??
                      old!.skills.map((skill) => ({ skill, required: true })),
                  ),
                )
              }
            >
              Chia lại số câu
            </button>
          </div>
        )}
      </section>

      <form
        aria-label={'Cài đặt bài thi cho ' + job.title}
        className={card}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <h2 className="text-base font-bold">Cài đặt bài thi</h2>
        <p>
          Đề có <b>{questionCount} câu</b>. Cần đúng ít nhất{' '}
          <b>
            {needed}/{questionCount} câu
          </b>{' '}
          để đạt.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {numbers.map(([key, label, min, max]) => (
            <label key={key} className="block space-y-1">
              <span>{label}</span>
              <input
                type="number"
                className={field}
                min={min}
                max={max}
                required
                value={settings[key]}
                onChange={(e) => {
                  touch();
                  setSettings({ ...settings, [key]: Number(e.target.value) });
                }}
              />
            </label>
          ))}
        </div>
        <p className="text-slate-600">
          Ngày tính từ lúc mời, sau khi chấm CV xong, theo giờ Việt Nam. Đổi
          điểm đạt không ảnh hưởng người đã được mời. Ai được mời tự động mà
          không vào thi trước khi bài đóng sẽ bị loại và nhận thư báo.
        </p>
        <label className="flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            className="size-4"
            checked={settings.enabled}
            disabled={!settings.enabled && (short || questionCount < 5)}
            onChange={(e) => {
              touch();
              setSettings({ ...settings, enabled: e.target.checked });
            }}
          />
          Bật bài thi
        </label>
        {questionCount < 5 || questionCount > 60 ? (
          <p>Đề cần từ 5 đến 60 câu.</p>
        ) : (
          short && (
            <p className="text-red-700">
              Chưa đủ câu đã duyệt nên{' '}
              {job.test?.enabled
                ? 'ứng viên chưa vào thi được.'
                : 'chưa bật được. Bạn vẫn lưu đề được.'}
            </p>
          )
        )}
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-emerald-800">
            {message}
          </p>
        )}
        <button
          className={primary}
          disabled={!!busy || questionCount < 5 || questionCount > 60}
        >
          {busy === 'save' ? 'Đang lưu…' : 'Lưu đề thi'}
        </button>
      </form>
    </div>
  );
}

function SkillRow({
  row,
  quote,
  have,
  drafts,
  running,
  change,
  remove,
  draft,
  add,
  children,
}: {
  row: BlueprintRow;
  quote?: string;
  have: Stock;
  drafts: Stock;
  running: boolean;
  change: (next: Partial<BlueprintRow>) => void;
  remove: () => void;
  draft: (want: Stock) => void;
  add: () => void;
  children: React.ReactNode;
}) {
  const need = total(row);
  const lacking = difficulties.filter((d) => have[d] < row[d]);
  const tight = difficulties.some((d) => have[d] < 2 * row[d]);
  const [state, tone] = !need
    ? ['Không vào đề', 'text-slate-600']
    : lacking.length
      ? [
          'Thiếu ' +
            lacking
              .map((d) => `${row[d] - have[d]} câu ${levels[d].toLowerCase()}`)
              .join(', '),
          'text-red-700',
        ]
      : tight
        ? ['Đủ, ít câu để đổi đề', 'text-amber-800']
        : ['Đủ câu', 'text-emerald-800'];
  // Up to twice what one test needs, minus what waits for approval.
  const want = Object.fromEntries(
    difficulties.map((d) => [d, Math.max(0, 2 * row[d] - have[d] - drafts[d])]),
  ) as Stock;
  const step = (by: 1 | -1) => {
    const d =
      by > 0
        ? 'MEDIUM'
        : difficulties.reduce((a, b) => (row[b] > row[a] ? b : a));
    change({ [d]: row[d] + by });
  };
  const round =
    'grid size-9 place-items-center rounded-lg border border-slate-300 text-lg disabled:opacity-40';
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
        <div className="min-w-48 flex-1">
          <p className="font-semibold">
            {row.skill}{' '}
            <span className="font-normal text-slate-600">
              {row.required ? 'Bắt buộc' : 'Ưu tiên'}
            </span>
          </p>
          {quote && <p className="text-slate-600">“{quote}”</p>}
        </div>
        <div
          role="group"
          aria-label={'Số câu ' + row.skill}
          className="flex items-center gap-2"
        >
          <button
            type="button"
            className={round}
            aria-label={'Bớt một câu ' + row.skill}
            disabled={!need}
            onClick={() => step(-1)}
          >
            −
          </button>
          <span className="w-14 text-center tabular-nums">
            <b>{need}</b> câu
          </span>
          <button
            type="button"
            className={round}
            aria-label={'Thêm một câu ' + row.skill}
            onClick={() => step(1)}
          >
            +
          </button>
        </div>
        <div className="w-44">
          <p>Có {total(have)} câu đã duyệt</p>
          <p className={'font-medium ' + tone}>{state}</p>
        </div>
      </div>
      <details>
        <summary className="cursor-pointer text-slate-600">
          Độ khó:{' '}
          {difficulties
            .map((d) => `${row[d]} ${levels[d].toLowerCase()}`)
            .join(', ')}
        </summary>
        <div className="mt-2 grid max-w-md grid-cols-3 gap-2">
          {difficulties.map((d) => (
            <label key={d} className="block space-y-1">
              <span>
                {levels[d]} (có {have[d]})
              </span>
              <input
                type="number"
                className={field}
                min={0}
                max={60}
                aria-label={`${row.skill}, ${levels[d]}`}
                value={row[d]}
                onChange={(e) =>
                  change({
                    [d]: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                  })
                }
              />
            </label>
          ))}
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        {need > 0 && total(want) > 0 && (
          <button
            type="button"
            className={secondary}
            disabled={running}
            onClick={() => draft(want)}
          >
            AI soạn thêm {total(want)} câu
          </button>
        )}
        <button type="button" className={secondary} onClick={add}>
          Thêm câu hỏi
        </button>
        <button
          type="button"
          className="px-2 py-2 font-semibold text-slate-700 underline"
          aria-label={`Bỏ ${row.skill} khỏi đề`}
          onClick={remove}
        >
          Bỏ khỏi đề
        </button>
        {total(drafts) > 0 && (
          <ExamLink
            href={`${examPaths.questions}?trang-thai=DRAFT&ky-nang=${encodeURIComponent(row.skill)}`}
            className="font-semibold text-rose-700 underline"
          >
            Duyệt {total(drafts)} câu nháp
          </ExamLink>
        )}
      </div>
      {children}
    </li>
  );
}
