import type { TestAnswer, TestAttempt, TestEvent } from '@prisma/client';

/** What the browser may report. Where someone looks is deliberately not here. */
export const CLIENT_EVENTS = [
  'TAB_HIDDEN',
  'FOCUS_LOST',
  'FULLSCREEN_EXIT',
  'COPY',
  'PASTE',
  'CONTEXT_MENU',
  'PRINT',
  'SECOND_SCREEN',
  'FACE_ABSENT',
  'MULTIPLE_FACES',
  'CAMERA_OFF',
  'CAMERA_COVERED',
] as const;
/** These have no length; the others last until they are closed. */
export const INSTANT_EVENTS = [
  'COPY',
  'PASTE',
  'CONTEXT_MENU',
  'PRINT',
] as const;
export const PHOTO_REASONS = [
  'START',
  'RANDOM',
  'FACE_ABSENT',
  'MULTIPLE_FACES',
  'CAMERA_COVERED',
] as const;
export const MAX_EVENTS = 500;
export const MAX_PHOTOS = 40;
export const MAX_PHOTO_BYTES = 200 * 1024;
/** Longer than a hidden tab may delay its timers (once a minute). */
export const SILENCE_MS = 75_000;

export type Level = 'CLEAR' | 'REVIEW' | 'CLOSE_REVIEW';
export type Assessment = {
  level: Level;
  reasons: { level: Exclude<Level, 'CLEAR'>; text: string }[];
};
const seconds = (ms: number) => Math.round(ms / 1000);

/** Turns the raw signs into one of three levels, always with the reasons. */
export function assess(
  attempt: Pick<
    TestAttempt,
    'startedAt' | 'submittedAt' | 'sessions' | 'cameraRequired'
  >,
  events: Pick<TestEvent, 'type' | 'at' | 'durationMs'>[],
  answers: Pick<TestAnswer, 'firstAt'>[],
  photoCount: number,
): Assessment {
  const reasons: Assessment['reasons'] = [];
  const end = (attempt.submittedAt ?? new Date()).getTime();
  const sum = (...types: string[]) => {
    const list = events.filter((e) => types.includes(e.type));
    // Never closed: it lasted until the end of the test.
    const ms = list.reduce(
      (total, e) => total + (e.durationMs ?? Math.max(0, end - e.at.getTime())),
      0,
    );
    return { count: list.length, ms };
  };
  const add = (close: boolean, text: string) =>
    reasons.push({ level: close ? 'CLOSE_REVIEW' : 'REVIEW', text });

  const away = sum('TAB_HIDDEN', 'FOCUS_LOST');
  if (away.count > 2 || away.ms >= 15_000)
    add(
      away.count >= 6 || away.ms >= 60_000,
      `Rời khỏi trang thi ${away.count} lần, tổng ${seconds(away.ms)} giây.`,
    );
  const exits = sum('FULLSCREEN_EXIT');
  if (exits.count > 1 || exits.ms >= 15_000)
    add(
      false,
      `Thoát toàn màn hình ${exits.count} lần, tổng ${seconds(exits.ms)} giây.`,
    );
  const copies = events.filter((e) =>
    ['COPY', 'PASTE', 'PRINT'].includes(e.type),
  ).length;
  if (copies) add(false, `Thử sao chép, dán hoặc in ${copies} lần.`);
  if (sum('SECOND_SCREEN').count) add(false, 'Có màn hình thứ hai khi thi.');
  const many = sum('MULTIPLE_FACES');
  if (many.count)
    add(
      many.count >= 3 || many.ms >= 30_000,
      `Có nhiều khuôn mặt trong khung hình ${many.count} lần, tổng ${seconds(many.ms)} giây.`,
    );
  const absent = sum('FACE_ABSENT');
  if (absent.ms >= 20_000)
    add(
      absent.ms >= 90_000,
      `Không thấy khuôn mặt ${absent.count} lần, tổng ${seconds(absent.ms)} giây.`,
    );
  const camera = sum('CAMERA_OFF', 'CAMERA_COVERED');
  if (camera.ms >= 10_000)
    add(
      camera.ms >= 60_000,
      `Camera bị tắt hoặc bị che ${camera.count} lần, tổng ${seconds(camera.ms)} giây.`,
    );
  if (attempt.cameraRequired && attempt.submittedAt && !photoCount)
    add(true, 'Không nhận được ảnh nào từ camera trong suốt bài thi.');
  const silent = sum('SIGNAL_LOST');
  if (silent.count)
    add(
      silent.ms >= 300_000,
      `Mất tín hiệu giám sát ${silent.count} lần, tổng ${seconds(silent.ms)} giây. Có thể do mạng.`,
    );
  if (attempt.sessions > 3)
    add(false, `Mở lại bài thi ${attempt.sessions - 1} lần.`);
  const fast = fastAnswers(attempt.startedAt, answers);
  if (fast >= 3 && fast >= answers.length * 0.25)
    add(false, `Trả lời ${fast} câu chỉ trong dưới 3 giây mỗi câu.`);

  const level =
    reasons.some((r) => r.level === 'CLOSE_REVIEW') || reasons.length >= 3
      ? 'CLOSE_REVIEW'
      : reasons.length
        ? 'REVIEW'
        : 'CLEAR';
  return { level, reasons };
}

/** First answers that came under three seconds after the one before. */
function fastAnswers(
  startedAt: Date | null,
  answers: Pick<TestAnswer, 'firstAt'>[],
) {
  const times = answers.map((a) => a.firstAt.getTime()).sort((a, b) => a - b);
  let last = startedAt?.getTime() ?? 0;
  let count = 0;
  for (const time of times) {
    if (time - last < 3000) count++;
    last = time;
  }
  return count;
}

/** Walks the JPEG's segments; a renamed file or a huge picture is refused. */
export function isSmallJpeg(buffer: Buffer) {
  if (
    buffer.length < 200 ||
    buffer.length > MAX_PHOTO_BYTES ||
    buffer.readUInt16BE(0) !== 0xffd8 ||
    buffer.readUInt16BE(buffer.length - 2) !== 0xffd9
  )
    return false;
  let at = 2;
  let sized = false;
  while (at + 9 < buffer.length) {
    if (buffer[at] !== 0xff) return false;
    const marker = buffer[at + 1];
    const length = buffer.readUInt16BE(at + 2);
    if (length < 2) return false;
    if (marker === 0xda) return sized;
    // Start of frame: height and width.
    if (marker >= 0xc0 && marker <= 0xc3) {
      const height = buffer.readUInt16BE(at + 5);
      const width = buffer.readUInt16BE(at + 7);
      if (!height || !width || height > 1280 || width > 1280) return false;
      sized = true;
    }
    at += 2 + length;
  }
  return false;
}
