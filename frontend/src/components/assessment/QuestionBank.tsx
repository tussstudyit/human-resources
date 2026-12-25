'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type {
  JobTestRow,
  QuestionPage,
  QuestionStatus,
  TestQuestion,
} from '@/types/assessment';
import GeneratePanel from './GeneratePanel';
import ImportPanel from './ImportPanel';
import QuestionForm from './QuestionForm';
import {
  card,
  field,
  LETTERS,
  levels,
  primary,
  reason,
  secondary,
} from './shared';

const tabs: [QuestionStatus, string][] = [
  ['DRAFT', 'Chờ duyệt'],
  ['APPROVED', 'Đã duyệt'],
  ['RETIRED', 'Đã ngưng'],
];

export default function QuestionBank({
  jobs,
  changed,
}: {
  jobs: JobTestRow[];
  changed: () => void;
}) {
  const [status, setStatus] = useState<QuestionStatus>('DRAFT');
  const [skill, setSkill] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<QuestionPage>();
  const [revision, setRevision] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState('');
  const [panel, setPanel] = useState<'' | 'ai' | 'add'>('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(
      () =>
        api
          .get<QuestionPage>('/assessment/questions', {
            params: {
              status,
              skill: skill || undefined,
              q: query.trim() || undefined,
              page,
            },
            signal: ctrl.signal,
          })
          .then((r) => {
            if (ctrl.signal.aborted) return;
            setData(r.data);
            setPicked([]);
            setError('');
          })
          .catch(() => {
            if (!ctrl.signal.aborted)
              setError('Không tải được ngân hàng câu hỏi. Hãy thử lại.');
          }),
      query ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [status, skill, query, page, revision]);
  const refresh = () => {
    setEditing('');
    setRevision((n) => n + 1);
    changed();
  };
  async function act(path: string, body?: object) {
    setBusy(true);
    setError('');
    try {
      await api.post('/assessment/questions/' + path, body);
      refresh();
    } catch (e) {
      setError(reason(e, 'Không thực hiện được. Hãy thử lại.'));
    } finally {
      setBusy(false);
    }
  }
  const skills = [...new Set(data?.counts.map((c) => c.skill))];
  const total = (key: QuestionStatus) =>
    data?.counts
      .filter((c) => c.status === key)
      .reduce((sum, c) => sum + c.count, 0) ?? 0;
  // Doubtful ones are approved one at a time.
  const bulk = data?.items.filter((q) => q.aiAgrees !== false) ?? [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          className={primary}
          aria-expanded={panel === 'ai'}
          onClick={() => setPanel(panel === 'ai' ? '' : 'ai')}
        >
          AI tạo câu hỏi
        </button>
        <button
          className={primary}
          aria-expanded={panel === 'add'}
          onClick={() => setPanel(panel === 'add' ? '' : 'add')}
        >
          Thêm câu hỏi
        </button>
      </div>
      {panel === 'ai' && <GeneratePanel jobs={jobs} changed={refresh} />}
      {panel === 'add' && (
        <section aria-label="Thêm câu hỏi" className={card}>
          <h3 className="text-base font-bold">Thêm câu hỏi</h3>
          <QuestionForm
            key={revision}
            skills={skills}
            saved={refresh}
            cancel={() => setPanel('')}
          />
          <hr className="border-slate-200" />
          <ImportPanel changed={refresh} />
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={status === key}
            className={status === key ? primary : secondary}
            onClick={() => {
              setStatus(key);
              setPage(1);
            }}
          >
            {label} ({total(key)})
          </button>
        ))}
        <select
          aria-label="Lọc theo kỹ năng"
          className={field + ' max-w-48'}
          value={skill}
          onChange={(e) => {
            setSkill(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Mọi kỹ năng</option>
          {skills.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Tìm câu hỏi"
          placeholder="Tìm câu hỏi"
          className={field + ' max-w-60'}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {status === 'DRAFT' && bulk.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4"
              checked={picked.length === bulk.length}
              onChange={(e) =>
                setPicked(e.target.checked ? bulk.map((q) => q.id) : [])
              }
            />
            Tôi đã xem các câu trong trang này
          </label>
          <button
            className={primary}
            disabled={busy || !picked.length}
            onClick={() => void act('approve', { ids: picked })}
          >
            Duyệt {picked.length} câu đã chọn
          </button>
        </div>
      )}
      {!data && !error && <p role="status">Đang tải…</p>}
      {data && !data.items.length && (
        <p className={card}>Không có câu hỏi nào ở mục này.</p>
      )}
      <ul className="space-y-3">
        {data?.items.map((q) => (
          <li key={q.id} className={card}>
            {editing === q.id ? (
              <QuestionForm
                question={q}
                skills={skills}
                saved={refresh}
                cancel={() => setEditing('')}
              />
            ) : (
              <Row
                question={q}
                picked={picked.includes(q.id)}
                pick={(on) =>
                  setPicked((old) =>
                    on ? [...old, q.id] : old.filter((id) => id !== q.id),
                  )
                }
              >
                {q.status !== 'APPROVED' && (
                  <button
                    className={secondary}
                    disabled={busy}
                    onClick={() => void act('approve', { ids: [q.id] })}
                  >
                    Duyệt câu này
                  </button>
                )}
                <button className={secondary} onClick={() => setEditing(q.id)}>
                  Sửa
                </button>
                {q.status !== 'RETIRED' && (
                  <button
                    className={secondary}
                    disabled={busy}
                    onClick={() => void act(q.id + '/retire')}
                  >
                    {q.status === 'DRAFT' ? 'Bỏ câu này' : 'Ngưng dùng'}
                  </button>
                )}
              </Row>
            )}
          </li>
        ))}
      </ul>
      {data && data.pages > 1 && (
        <nav
          aria-label="Trang câu hỏi"
          className="flex items-center gap-3 text-sm"
        >
          <button
            className={secondary}
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Trang trước
          </button>
          Trang {page}/{data.pages}
          <button
            className={secondary}
            disabled={page >= data.pages}
            onClick={() => setPage(page + 1)}
          >
            Trang sau
          </button>
        </nav>
      )}
    </div>
  );
}

function Row({
  question: q,
  picked,
  pick,
  children,
}: {
  question: TestQuestion;
  picked: boolean;
  pick: (on: boolean) => void;
  children: React.ReactNode;
}) {
  const doubtful = q.aiAgrees === false;
  return (
    <>
      <div className="flex items-start gap-3">
        {q.status === 'DRAFT' && !doubtful && (
          <input
            type="checkbox"
            className="mt-1 size-4"
            aria-label={'Chọn câu: ' + q.text}
            checked={picked}
            onChange={(e) => pick(e.target.checked)}
          />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-medium whitespace-pre-wrap">{q.text}</p>
          <ol className="space-y-1">
            {q.options.map((option, i) => (
              <li
                key={i}
                className={
                  'whitespace-pre-wrap ' +
                  (i === q.correct ? 'font-semibold text-emerald-800' : '')
                }
              >
                {LETTERS[i]}. {option}
                {i === q.correct && ' (đáp án đúng)'}
              </li>
            ))}
          </ol>
          {doubtful && (
            <p className="rounded-lg bg-amber-50 p-2 text-amber-950">
              Cần xem kỹ đáp án. Khi tự giải lại, AI{' '}
              {q.aiAnswer === null
                ? 'không chọn được đáp án nào.'
                : `chọn ${LETTERS[q.aiAnswer]}.`}
            </p>
          )}
          <p className="text-xs text-slate-600">
            {q.skill} · {levels[q.difficulty]} ·{' '}
            {q.source === 'AI'
              ? 'AI soạn'
              : q.source === 'IMPORT'
                ? 'Nhập từ tệp'
                : 'HR soạn'}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </>
  );
}
