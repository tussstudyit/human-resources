import { randomInt } from 'node:crypto';
import type { TestQuestion } from '@prisma/client';
import type { BlueprintRow } from './blueprint.js';
import { DIFFICULTIES } from './question.js';
import { skillKey } from './skills.js';

/** One question as this candidate sees it; correct is an index in options. */
export type PaperQuestion = {
  id: string;
  text: string;
  options: string[];
  correct: number;
  skill: string;
  difficulty: string;
};
const DAY = 86_400_000;
// Vietnam has no daylight saving time.
const VIETNAM = 7 * 3_600_000;
const vietnamMidnight = (at: Date, days: number) =>
  (Math.floor((at.getTime() + VIETNAM) / DAY) + days) * DAY - VIETNAM;

/** Opens at 00:00 and closes at the end of a day, both counted in Vietnam. */
export function testWindow(
  applied: Date,
  openAfterDays: number,
  closeAfterDays: number,
) {
  return {
    opensAt: new Date(vietnamMidnight(applied, openAfterDays)),
    closesAt: new Date(vietnamMidnight(applied, closeAfterDays + 1) - 1),
  };
}

export function shuffle<T>(list: T[]): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

type BankQuestion = Pick<
  TestQuestion,
  'id' | 'text' | 'options' | 'correct' | 'skill' | 'difficulty'
>;

/**
 * Random questions, but the same number per skill and difficulty for everyone,
 * so scores can be compared. Null when any part is short: nothing is swapped.
 */
export function drawByBlueprint(
  bank: BankQuestion[],
  blueprint: BlueprintRow[],
): PaperQuestion[] | null {
  const drawn: BankQuestion[] = [];
  for (const row of blueprint)
    for (const difficulty of DIFFICULTIES) {
      const fitting = bank.filter(
        (q) =>
          q.difficulty === difficulty &&
          skillKey(q.skill) === skillKey(row.skill),
      );
      if (fitting.length < row[difficulty]) return null;
      drawn.push(...shuffle(fitting).slice(0, row[difficulty]));
    }
  return asPaper(drawn);
}

/** For tests set up before blueprints: shared evenly between skills. */
export function drawPaper(
  bank: BankQuestion[],
  count: number,
): PaperQuestion[] | null {
  if (bank.length < count) return null;
  const bySkill = new Map<string, BankQuestion[]>();
  for (const q of shuffle(bank))
    bySkill.set(q.skill, [...(bySkill.get(q.skill) ?? []), q]);
  const piles = shuffle([...bySkill.values()]);
  const drawn: BankQuestion[] = [];
  for (let i = 0; drawn.length < count; i++) {
    const next = piles[i % piles.length].pop();
    if (next) drawn.push(next);
  }
  return asPaper(drawn);
}

function asPaper(questions: BankQuestion[]): PaperQuestion[] {
  return shuffle(questions).map(
    ({ id, text, options, correct, skill, difficulty }) => {
      const order = shuffle((options as string[]).map((_, i) => i));
      return {
        id,
        text,
        options: order.map((i) => (options as string[])[i]),
        correct: order.indexOf(correct),
        skill,
        difficulty,
      };
    },
  );
}

export const scoreOf = (
  paper: PaperQuestion[],
  answers: { position: number; choice: number | null }[],
) => answers.filter((a) => paper[a.position]?.correct === a.choice).length;

/** Correct answers per skill, in the order of the paper's skills by name. */
export function scoreBySkill(
  paper: PaperQuestion[],
  answers: { position: number; choice: number | null }[],
) {
  const choices = new Map(answers.map((a) => [a.position, a.choice]));
  const result = new Map<
    string,
    { skill: string; correct: number; total: number }
  >();
  paper.forEach((q, position) => {
    const key = skillKey(q.skill);
    const row = result.get(key) ?? { skill: q.skill, correct: 0, total: 0 };
    row.total++;
    if (choices.get(position) === q.correct) row.correct++;
    result.set(key, row);
  });
  return [...result.values()].sort((a, b) => a.skill.localeCompare(b.skill));
}
