import { examState } from './blueprint.js';
import { questionFlag } from './question-bank.service.js';
import { groupResult, neededToPass } from './results.js';

const base = {
  submitted: true,
  passed: true,
  level: 'CLEAR' as const,
  decision: null,
  stage: 'EVALUATED',
  sending: false,
};
describe('sorting results', () => {
  it('rounds the answers needed up', () => {
    expect(neededToPass(20, 60)).toBe(12);
    expect(neededToPass(11, 60)).toBe(7);
    expect(neededToPass(7, 100)).toBe(7);
    expect(neededToPass(5, 1)).toBe(1);
  });
  it.each([
    ['a clean pass', {}, 'PASSED', 'INTERVIEW'],
    ['a pass with warnings', { level: 'REVIEW' }, 'REVIEW', 'REVIEW'],
    ['strong warnings', { level: 'CLOSE_REVIEW' }, 'REVIEW', 'REVIEW'],
    [
      'warnings HR accepted',
      { level: 'CLOSE_REVIEW', decision: 'ACCEPTED' },
      'PASSED',
      'INTERVIEW',
    ],
    ['too few points', { passed: false }, 'FAILED', 'CONFIRM'],
    [
      'too few points and warnings',
      { passed: false, level: 'CLOSE_REVIEW' },
      'FAILED',
      'CONFIRM',
    ],
    [
      'a confirmed fail',
      { passed: false, decision: 'NOT_PASSED' },
      'FAILED',
      null,
    ],
    [
      'invited anyway',
      { passed: false, decision: 'INVITE_ANYWAY' },
      'PASSED',
      'INTERVIEW',
    ],
    ['a mail on its way', { sending: true }, 'PASSED', null],
    ['an interview', { stage: 'INTERVIEW' }, 'INTERVIEW', null],
    ['a closed profile', { stage: 'REJECTED' }, 'PASSED', null],
    [
      'an unfinished test',
      { submitted: false, passed: false, level: null },
      'UNFINISHED',
      null,
    ],
  ])('puts %s where it belongs', (_name, extra, group, todo) => {
    expect(groupResult({ ...base, ...(extra as object) })).toEqual({
      group,
      todo,
    });
  });
});

it('flags a question only after enough uses', () => {
  expect(questionFlag({ used: 9, rate: 100 })).toBeNull();
  expect(questionFlag({ used: 10, rate: 91 })).toBe('TOO_EASY');
  expect(questionFlag({ used: 10, rate: 90 })).toBeNull();
  expect(questionFlag({ used: 10, rate: 20 })).toBeNull();
  expect(questionFlag({ used: 10, rate: 19 })).toBe('CHECK_KEY');
  expect(questionFlag()).toBeNull();
});

it('names the state of an exam', () => {
  const stock = new Map([['react', { EASY: 1, MEDIUM: 4, HARD: 0 }]]);
  const test = (enabled: boolean, HARD: number, blueprint = true) => ({
    enabled,
    questionCount: 5 + HARD,
    skills: ['React'],
    blueprint: blueprint
      ? [{ skill: 'React', required: true, EASY: 1, MEDIUM: 4, HARD }]
      : null,
  });
  expect(examState(null, stock).state).toBe('NONE');
  expect(examState(test(false, 0), stock).state).toBe('READY');
  expect(examState(test(true, 0), stock).state).toBe('ACTIVE');
  expect(examState(test(true, 2), stock)).toEqual({
    state: 'SHORT',
    missing: 2,
    gaps: [{ skill: 'React', difficulty: 'HARD', count: 2 }],
  });
  expect(examState(test(false, 3, false), stock)).toMatchObject({
    state: 'SHORT',
    missing: 3,
  });
});
