'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import type {
  Difficulty,
  QuestionInput,
  TestQuestion,
} from '@/types/assessment';
import { field, LETTERS, levels, primary, reason, secondary } from './shared';

export default function QuestionForm({
  question,
  skills,
  saved,
  cancel,
}: {
  question?: TestQuestion;
  skills: string[];
  saved: () => void;
  cancel: () => void;
}) {
  const [draft, setDraft] = useState<QuestionInput>(
    question ?? {
      text: '',
      options: ['', '', '', ''],
      correct: -1,
      skill: skills[0] ?? '',
      difficulty: 'MEDIUM',
    },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (next: Partial<QuestionInput>) =>
    setDraft((old) => ({ ...old, ...next }));
  async function save() {
    // Empty boxes at the end are simply unused.
    const options = draft.options.map((o) => o.trim());
    while (options.length && !options.at(-1)) options.pop();
    if (draft.correct < 0 || draft.correct >= options.length)
      return setError('Hãy chọn đáp án đúng.');
    setBusy(true);
    setError('');
    const body: QuestionInput = {
      text: draft.text,
      options,
      correct: draft.correct,
      skill: draft.skill,
      difficulty: draft.difficulty,
      ...(draft.explanation?.trim() && {
        explanation: draft.explanation.trim(),
      }),
    };
    try {
      if (question)
        await api.patch('/assessment/questions/' + question.id, body);
      else await api.post('/assessment/questions', body);
      saved();
    } catch (e) {
      setError(reason(e, 'Không lưu được câu hỏi. Hãy thử lại.'));
      setBusy(false);
    }
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="block space-y-1">
        <span className="font-medium">Câu hỏi</span>
        <textarea
          className={field}
          rows={3}
          maxLength={1000}
          value={draft.text}
          onChange={(e) => change({ text: e.target.value })}
        />
      </label>
      <fieldset className="space-y-2">
        <legend className="font-medium">
          Lựa chọn, đánh dấu một đáp án đúng
        </legend>
        {draft.options.map((option, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="radio"
              name="correct"
              className="size-4"
              aria-label={'Đáp án đúng là ' + LETTERS[i]}
              checked={draft.correct === i}
              onChange={() => change({ correct: i })}
            />
            <span aria-hidden>{LETTERS[i]}</span>
            <input
              className={field}
              aria-label={'Lựa chọn ' + LETTERS[i]}
              maxLength={300}
              value={option}
              onChange={(e) =>
                change({
                  options: draft.options.map((o, j) =>
                    j === i ? e.target.value : o,
                  ),
                })
              }
            />
          </div>
        ))}
        {draft.options.length < 6 && (
          <button
            type="button"
            className="font-semibold text-rose-700"
            onClick={() => change({ options: [...draft.options, ''] })}
          >
            Thêm lựa chọn
          </button>
        )}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="font-medium">Kỹ năng</span>
          <input
            className={field}
            list="assessment-skills"
            maxLength={60}
            value={draft.skill}
            onChange={(e) => change({ skill: e.target.value })}
          />
          <datalist id="assessment-skills">
            {skills.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Độ khó</span>
          <select
            className={field}
            value={draft.difficulty}
            onChange={(e) =>
              change({ difficulty: e.target.value as Difficulty })
            }
          >
            {Object.entries(levels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block space-y-1">
        <span className="font-medium">
          Giải thích đáp án (không bắt buộc, ứng viên không thấy)
        </span>
        <textarea
          className={field}
          rows={2}
          maxLength={1000}
          value={draft.explanation ?? ''}
          onChange={(e) => change({ explanation: e.target.value })}
        />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={primary} disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu câu hỏi'}
        </button>
        <button type="button" className={secondary} onClick={cancel}>
          Đóng
        </button>
      </div>
      {question?.status === 'APPROVED' && (
        <p className="text-slate-600">
          Sửa xong, câu này về trạng thái nháp và cần duyệt lại. Bài thi đang
          làm không đổi.
        </p>
      )}
    </form>
  );
}
