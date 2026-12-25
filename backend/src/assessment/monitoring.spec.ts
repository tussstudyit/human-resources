import { assess, isSmallJpeg } from './monitoring.js';

const start = new Date('2026-12-26T01:00:00Z');
const at = (s: number) => new Date(start.getTime() + s * 1000);
const attempt = {
  startedAt: start,
  submittedAt: at(1200),
  sessions: 1,
  cameraRequired: true,
};
const event = (type: string, s: number, seconds: number | null) => ({
  type,
  at: at(s),
  durationMs: seconds === null ? null : seconds * 1000,
});
const calm = [20, 60, 100, 140].map((s) => ({ firstAt: at(s) }));
const check = (
  events: ReturnType<typeof event>[] = [],
  { answers = calm, photos = 5, ...change } = {} as {
    answers?: typeof calm;
    photos?: number;
    sessions?: number;
    cameraRequired?: boolean;
  },
) => assess({ ...attempt, ...change }, events, answers, photos);

describe('monitoring levels', () => {
  it('stays clear for an ordinary test with small slips', () => {
    expect(check()).toEqual({ level: 'CLEAR', reasons: [] });
    expect(
      check([
        event('FOCUS_LOST', 100, 2),
        event('FACE_ABSENT', 200, 6),
        event('FULLSCREEN_EXIT', 300, 3),
        event('CONTEXT_MENU', 400, null),
      ]).level,
    ).toBe('CLEAR');
  });
  it.each([
    ['TAB_HIDDEN', 20, 'REVIEW'],
    ['TAB_HIDDEN', 70, 'CLOSE_REVIEW'],
    ['FULLSCREEN_EXIT', 30, 'REVIEW'],
    ['COPY', null, 'REVIEW'],
    ['PRINT', null, 'REVIEW'],
    ['SECOND_SCREEN', 300, 'REVIEW'],
    ['MULTIPLE_FACES', 5, 'REVIEW'],
    ['MULTIPLE_FACES', 40, 'CLOSE_REVIEW'],
    ['FACE_ABSENT', 25, 'REVIEW'],
    ['FACE_ABSENT', 100, 'CLOSE_REVIEW'],
    ['CAMERA_OFF', 15, 'REVIEW'],
    ['CAMERA_COVERED', 90, 'CLOSE_REVIEW'],
    ['SIGNAL_LOST', 80, 'REVIEW'],
    ['SIGNAL_LOST', 400, 'CLOSE_REVIEW'],
  ])('%s for %s s is %s, with one reason', (type, seconds, level) => {
    const result = check([event(type, 100, seconds)]);
    expect(result.level).toBe(level);
    expect(result.reasons).toHaveLength(1);
  });
  it('counts a sign that never ended until the test was submitted', () => {
    expect(check([event('TAB_HIDDEN', 1000, null)]).reasons[0].text).toContain(
      '200 giây',
    );
  });
  it('asks for a closer look when three different signs meet', () => {
    expect(
      check([
        event('COPY', 1, null),
        event('SECOND_SCREEN', 1, 5),
        event('MULTIPLE_FACES', 9, 4),
      ]).level,
    ).toBe('CLOSE_REVIEW');
  });
  it('notices rushed answers, repeated opening and a camera that sent nothing', () => {
    const rushed = [1, 2, 3, 4, 100].map((s) => ({ firstAt: at(s) }));
    expect(check([], { answers: rushed }).reasons[0].text).toContain('4 câu');
    expect(check([], { sessions: 5 }).level).toBe('REVIEW');
    expect(check([], { photos: 0 }).level).toBe('CLOSE_REVIEW');
    expect(check([], { photos: 0, cameraRequired: false }).level).toBe('CLEAR');
  });
});

/** The segments of a JPEG, without real picture data. */
const jpeg = (width: number, height: number, padding = 300) =>
  Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8]),
    Buffer.from([height >> 8, height & 255, width >> 8, width & 255]),
    Buffer.from([1, 1, 17, 0, 0xff, 0xda, 0, 2]),
    Buffer.alloc(padding, 1),
    Buffer.from([0xff, 0xd9]),
  ]);
describe('photo check', () => {
  it('accepts a small JPEG only', () => {
    expect(isSmallJpeg(jpeg(320, 240))).toBe(true);
    expect(isSmallJpeg(jpeg(4000, 3000))).toBe(false);
    expect(isSmallJpeg(jpeg(320, 240, 300_000))).toBe(false);
    expect(isSmallJpeg(jpeg(320, 240).subarray(0, 250))).toBe(false);
    const png = jpeg(320, 240);
    png[0] = 0x89;
    expect(isSmallJpeg(png)).toBe(false);
    expect(
      isSmallJpeg(
        Buffer.concat([
          Buffer.from([0xff, 0xd8]),
          Buffer.from('<script>'.repeat(60)),
          Buffer.from([0xff, 0xd9]),
        ]),
      ),
    ).toBe(false);
  });
});
