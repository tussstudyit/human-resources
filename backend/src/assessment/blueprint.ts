import { DIFFICULTIES, type Difficulty } from './question.js';
import { skillKey } from './skills.js';

export const LEVELS = [
  'INTERN',
  'FRESHER',
  'JUNIOR',
  'MIDDLE',
  'SENIOR',
  'LEAD',
] as const;
export type Level = (typeof LEVELS)[number];
/** How many questions of each difficulty every candidate gets for one skill. */
export type BlueprintRow = { skill: string; required: boolean } & Record<
  Difficulty,
  number
>;
export type Stock = Record<Difficulty, number>;

const MIX: Record<Level, Stock> = {
  INTERN: { EASY: 0.6, MEDIUM: 0.4, HARD: 0 },
  FRESHER: { EASY: 0.5, MEDIUM: 0.4, HARD: 0.1 },
  JUNIOR: { EASY: 0.4, MEDIUM: 0.5, HARD: 0.1 },
  MIDDLE: { EASY: 0.2, MEDIUM: 0.5, HARD: 0.3 },
  SENIOR: { EASY: 0.1, MEDIUM: 0.5, HARD: 0.4 },
  LEAD: { EASY: 0.1, MEDIUM: 0.4, HARD: 0.5 },
};
const REQUIRED_WEIGHT = 2;

export const rowTotal = (row: Stock) =>
  DIFFICULTIES.reduce((sum, d) => sum + row[d], 0);
export const totalOf = (rows: Stock[]) =>
  rows.reduce((sum, row) => sum + rowTotal(row), 0);

/**
 * Required skills get twice the questions of preferred ones. When there are
 * more skills than questions, the last ones get none and HR sees that.
 */
export function proposeBlueprint(
  skills: { skill: string; required: boolean }[],
  count: number,
  level: Level,
): BlueprintRow[] {
  const ordered = [
    ...skills.filter((s) => s.required),
    ...skills.filter((s) => !s.required),
  ];
  const given = ordered.map((_, i) => (i < count ? 1 : 0) as number);
  const weight = (i: number) => (ordered[i].required ? REQUIRED_WEIGHT : 1);
  // Each further question goes to the skill furthest behind its share.
  for (let left = count - ordered.length; left > 0 && ordered.length; left--) {
    let next = 0;
    for (let i = 1; i < ordered.length; i++)
      if (given[i] / weight(i) < given[next] / weight(next)) next = i;
    given[next]++;
  }
  // Rounding is carried from skill to skill, so the whole test keeps the mix.
  const owed: Stock = { EASY: 0, MEDIUM: 0, HARD: 0 };
  return ordered.map(({ skill, required }, i) => {
    const row: BlueprintRow = { skill, required, EASY: 0, MEDIUM: 0, HARD: 0 };
    for (let n = 0; n < given[i]; n++) {
      for (const d of DIFFICULTIES) owed[d] += MIX[level][d];
      const next = DIFFICULTIES.reduce((a, b) =>
        owed[b] > owed[a] + 1e-9 ? b : a,
      );
      owed[next]--;
      row[next]++;
    }
    return row;
  });
}

export type Gap = { skill: string; difficulty: Difficulty; count: number };
/** What the library lacks, per skill and difficulty. Empty when it is enough. */
export const gapsOf = (rows: BlueprintRow[], stock: Map<string, Stock>) =>
  rows.flatMap((row) =>
    DIFFICULTIES.flatMap((difficulty): Gap[] => {
      const have = stock.get(skillKey(row.skill))?.[difficulty] ?? 0;
      return have < row[difficulty]
        ? [{ skill: row.skill, difficulty, count: row[difficulty] - have }]
        : [];
    }),
  );
/** The same in words that HR can act on. */
export function shortages(rows: BlueprintRow[], stock: Map<string, Stock>) {
  const label = { EASY: 'dễ', MEDIUM: 'trung bình', HARD: 'khó' };
  return gapsOf(rows, stock).map(
    (g) => `${g.skill} thiếu ${g.count} câu ${label[g.difficulty]}`,
  );
}

/** Short wins over everything: an enabled test without questions is no test. */
export function examState(
  test: {
    enabled: boolean;
    questionCount: number;
    skills: unknown;
    blueprint: unknown;
  } | null,
  stock: Map<string, Stock>,
) {
  if (!test) return { state: 'NONE' as const, missing: 0, gaps: [] };
  const gaps = test.blueprint
    ? gapsOf(test.blueprint as BlueprintRow[], stock)
    : [];
  const have = totalOf(
    [...new Set((test.skills as string[]).map(skillKey))].flatMap(
      (s) => stock.get(s) ?? [],
    ),
  );
  const missing = test.blueprint
    ? gaps.reduce((sum, g) => sum + g.count, 0)
    : Math.max(0, test.questionCount - have);
  return {
    state: missing
      ? ('SHORT' as const)
      : test.enabled
        ? ('ACTIVE' as const)
        : ('READY' as const),
    missing,
    gaps,
  };
}
