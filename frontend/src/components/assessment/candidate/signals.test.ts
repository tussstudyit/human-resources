import { expect, it } from 'vitest';
import { SignalLog } from './signals';

const types = (log: SignalLog, now = 0) =>
  log.batch(now).signs.map((s) => [s.type, s.duration]);

it('ignores a short absence and dates a real one from its beginning', () => {
  const log = new SignalLog();
  log.set('FACE_ABSENT', true, 0);
  log.set('FACE_ABSENT', true, 3500);
  log.set('FACE_ABSENT', false, 3600);
  log.set('FACE_ABSENT', false, 5200);
  expect(log.size).toBe(0);
  expect(log.set('FACE_ABSENT', true, 10_000)).toBe(false);
  expect(log.set('FACE_ABSENT', true, 14_500)).toBe(true);
  expect(log.set('FACE_ABSENT', true, 15_000)).toBe(false);
  expect(log.batch(15_000).signs).toMatchObject([
    { type: 'FACE_ABSENT', ago: 5000 },
  ]);
  // One good picture in between does not split it in two.
  log.set('FACE_ABSENT', false, 16_000);
  log.set('FACE_ABSENT', true, 16_500);
  log.set('FACE_ABSENT', false, 20_000);
  log.set('FACE_ABSENT', false, 22_000);
  expect(types(log)).toEqual([['FACE_ABSENT', 10_000]]);
});

it('keeps signs until they are confirmed, under the same id', () => {
  const log = new SignalLog();
  log.set('TAB_HIDDEN', true, 0);
  const first = log.batch(100);
  const again = log.batch(200);
  expect(again.signs[0].id).toBe(first.signs[0].id);
  // It ends while the first message is still on its way.
  log.set('TAB_HIDDEN', false, 5000);
  first.confirm();
  const last = log.batch(6000);
  expect(last.signs).toEqual([
    { id: first.signs[0].id, type: 'TAB_HIDDEN', ago: 6000, duration: 5000 },
  ]);
  last.confirm();
  expect(log.size).toBe(0);
});

it('sends at most fifty at once and loses none', () => {
  const log = new SignalLog();
  for (let i = 0; i < 60; i++) log.pulse('COPY', i);
  const batch = log.batch(100);
  expect(batch.signs).toHaveLength(50);
  batch.confirm();
  expect(log.batch(100).signs).toHaveLength(10);
});
