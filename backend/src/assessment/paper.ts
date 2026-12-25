import { randomInt } from 'node:crypto';
import type { TestQuestion } from '@prisma/client';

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

/** Random questions, shared evenly between skills. Null when there are too few. */
export function drawPaper(
  bank: Pick<
    TestQuestion,
    'id' | 'text' | 'options' | 'correct' | 'skill' | 'difficulty'
  >[],
  count: number,
): PaperQuestion[] | null {
  if (bank.length < count) return null;
  const bySkill = new Map<string, typeof bank>();
  for (const q of shuffle(bank))
    bySkill.set(q.skill, [...(bySkill.get(q.skill) ?? []), q]);
  const piles = shuffle([...bySkill.values()]);
  const drawn: typeof bank = [];
  for (let i = 0; drawn.length < count; i++) {
    const next = piles[i % piles.length].pop();
    if (next) drawn.push(next);
  }
  return shuffle(drawn).map(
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
