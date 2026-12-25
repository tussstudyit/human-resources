import type { Assessment } from './monitoring.js';

/** Right answers needed: 60% of 11 questions is 7, never 6. */
export const neededToPass = (questionCount: number, passPercent: number) =>
  Math.ceil((questionCount * passPercent) / 100);

export const DECISIONS = ['ACCEPTED', 'NOT_PASSED', 'INVITE_ANYWAY'] as const;
export type Decision = (typeof DECISIONS)[number];
export type Group = 'REVIEW' | 'PASSED' | 'FAILED' | 'UNFINISHED' | 'INTERVIEW';
/** What HR has to do next, if anything. */
export type Todo = 'REVIEW' | 'INTERVIEW' | 'CONFIRM' | null;

/**
 * The one place that sorts results, for the lists and for the counts.
 * Warnings only ask HR to look; they never move anyone to FAILED.
 */
export function groupResult(result: {
  submitted: boolean;
  passed: boolean;
  level: Assessment['level'] | null;
  decision: Decision | null;
  stage: string;
  /** The interview mail is on its way, so nothing is left to press. */
  sending: boolean;
}): { group: Group; todo: Todo } {
  const { submitted, passed, level, decision, stage, sending } = result;
  if (stage === 'INTERVIEW') return { group: 'INTERVIEW', todo: null };
  if (!submitted) return { group: 'UNFINISHED', todo: null };
  const closed = stage === 'REJECTED' || stage === 'TALENT_POOL';
  const waiting = (todo: Todo) => (closed || sending ? null : todo);
  if (decision === 'NOT_PASSED') return { group: 'FAILED', todo: null };
  if (!decision && level !== null && level !== 'CLEAR')
    return { group: 'REVIEW', todo: waiting('REVIEW') };
  if (!passed && !decision)
    return { group: 'FAILED', todo: waiting('CONFIRM') };
  return { group: 'PASSED', todo: waiting('INTERVIEW') };
}
