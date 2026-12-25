import { canonicalSkill } from './skills.js';

export const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export type QuestionInput = {
  text: string;
  options: string[];
  correct: number;
  skill: string;
  difficulty: Difficulty;
  explanation?: string | null;
};

/** Line breaks and indentation stay: some questions contain code. */
function tidy(value: unknown) {
  const lines = String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ')
    // Text copied from a web page is often indented with these.
    .replace(/\u00a0/g, ' ')
    .trimEnd()
    .replace(/^(\s*\n)+/, '')
    .split('\n');
  // The first line starts at the margin, the others keep their place to it.
  const margin = lines[0].search(/\S|$/);
  return lines
    .map((line) => line.slice(Math.min(margin, line.search(/\S|$/))).trimEnd())
    .join('\n');
}
// Only punctuation at the end of a word: "a.b" and "a?.b" are two questions.
export const keyOf = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[?.!:]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
// Options are shuffled for every candidate, so they cannot refer to each other.
const refersToOthers =
  /(^|\s)(cả|both)\s+(hai|ba|2|3|[a-f](\s|,|$))|(tất cả|không có|all|none)\s.*(trên|above)|(đáp án|option)\s+[a-f](\s|$)/i;
// "A và B đều đúng", "Chỉ A và C", "A, B và D".
const joinsLetters =
  /^((chỉ|only)\s+)?[a-f](\s*,\s*[a-f])*\s*,?\s*(và\s+[a-f][\s.]*$|(và|and|&)\s*[a-f]\s+(đều|cùng|đúng|sai|are)(\s|$))/i;
// Capitals only: "a & b" and "a and b" are also code.
const joinsCapitals =
  /^((Chỉ|Only)\s+)?[A-F](\s*,\s*[A-F])*\s*,?\s*(and|&)\s*[A-F][\s.]*$/;

/** Returns the cleaned question, or what HR has to fix. */
export function checkQuestion(
  raw: Partial<Record<keyof QuestionInput, unknown>>,
): { question: QuestionInput; error?: undefined } | { error: string } {
  const text = tidy(raw.text);
  if (text.length < 10 || text.length > 1000)
    return { error: 'Câu hỏi cần từ 10 đến 1000 ký tự.' };
  const options = Array.isArray(raw.options) ? raw.options.map(tidy) : [];
  if (options.length < 2 || options.length > 6 || options.some((o) => !o))
    return { error: 'Cần từ 2 đến 6 lựa chọn, không để trống ở giữa.' };
  if (options.some((o) => o.length > 300))
    return { error: 'Mỗi lựa chọn tối đa 300 ký tự.' };
  // Case matters in code, for example "String" and "string".
  if (
    new Set(options.map((o) => o.replace(/[\s.]+$/, ''))).size < options.length
  )
    return { error: 'Có hai lựa chọn giống nhau.' };
  if (
    options.some((o) =>
      [refersToOthers, joinsLetters, joinsCapitals].some((r) => r.test(o)),
    )
  )
    return {
      error:
        'Không dùng lựa chọn nhắc tới lựa chọn khác, ví dụ "Cả A và B", vì thứ tự sẽ bị trộn.',
    };
  if (
    !Number.isInteger(raw.correct) ||
    (raw.correct as number) < 0 ||
    (raw.correct as number) >= options.length
  )
    return { error: 'Đáp án đúng phải là một trong các lựa chọn đã nhập.' };
  const skill = canonicalSkill(tidy(raw.skill).replace(/\n/g, ' '));
  if (!skill || skill.length > 60)
    return { error: 'Cần kỹ năng, tối đa 60 ký tự.' };
  if (!DIFFICULTIES.includes(raw.difficulty as Difficulty))
    return { error: 'Độ khó phải là Dễ, Trung bình hoặc Khó.' };
  const explanation = tidy(raw.explanation);
  if (explanation.length > 1000)
    return { error: 'Giải thích tối đa 1000 ký tự.' };
  return {
    question: {
      text,
      options,
      correct: raw.correct as number,
      skill,
      difficulty: raw.difficulty as Difficulty,
      ...(explanation && { explanation }),
    },
  };
}
