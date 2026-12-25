import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { SignType } from '@/types/assessment';
import type { StageState } from '@/components/recruitment/CameraStage';
import { secondScreen } from './device';
import { SignalLog } from './signals';
import { TestError, type TestCall } from './testApi';

const BEAT = 10_000;
/** A picture older than this means the camera froze. */
const STALE = 5_000;
const RANDOM_PHOTOS = 6;
const EVENT_PHOTOS = 20;
const photographed: SignType[] = [
  'FACE_ABSENT',
  'MULTIPLE_FACES',
  'CAMERA_COVERED',
];

/** Watches the page and the camera while a test is open. */
export function useMonitor({
  call,
  session,
  camera,
  minutes,
  time,
  stopped,
}: {
  call: TestCall;
  session: string;
  /** Null when HR waived the camera. */
  camera: { stage?: StageState; broken: boolean } | null;
  minutes: number;
  time: (remainingMs: number) => void;
  stopped: (error: TestError) => void;
}) {
  const [log] = useState(() => new SignalLog());
  /** Why the questions are hidden right now, or null. */
  const [cover, setCover] = useState<'PAGE' | 'FULLSCREEN' | 'CAMERA' | null>(
    null,
  );
  const latest = useRef({ camera, time, stopped });
  useEffect(() => {
    latest.current = { camera, time, stopped };
  });
  const seen = useRef({ at: 0, sample: undefined as StageState['sample'] });
  useEffect(() => {
    if (camera?.stage?.sample && camera.stage.sample !== seen.current.sample)
      seen.current = { at: performance.now(), sample: camera.stage.sample };
  });

  const sending = useRef<Promise<void>>(undefined);
  const send = useCallback(() => {
    sending.current ??= (async () => {
      const { signs, confirm } = log.batch(performance.now());
      try {
        const { remainingMs } = await call<{ remainingMs: number }>(
          'POST',
          '/events',
          { events: signs },
          session,
        );
        confirm();
        latest.current.time(remainingMs);
      } catch (e) {
        // Kept in the log and sent with the next beat.
        if (!(e as TestError).temporary) latest.current.stopped(e as TestError);
      }
      sending.current = undefined;
    })();
    return sending.current;
  }, [call, log, session]);

  // Before the first paint: no question is ever on screen without the watch.
  useLayoutEffect(() => {
    let shots = 0;
    let shooting = false;
    async function shoot(reason: string) {
      const stage = latest.current.camera?.stage;
      if (!stage || shooting) return;
      shooting = true;
      try {
        const taken = performance.now();
        const photo = await stage.capture();
        for (let attempt = 0; photo && attempt < 3; attempt++) {
          const body = new FormData();
          body.append('reason', reason);
          body.append('ago', String(Math.round(performance.now() - taken)));
          body.append('photo', photo, 'photo.jpg');
          try {
            await call('POST', '/photos', body, session);
            break;
          } catch (e) {
            if (!(e as TestError).temporary) break;
            await new Promise((r) => setTimeout(r, 3000));
          }
        }
      } finally {
        shooting = false;
      }
    }
    // One at the beginning, then at moments nobody can predict.
    const length = minutes * 60_000;
    const plan = [
      1000,
      ...Array.from(
        { length: RANDOM_PHOTOS },
        (_, i) => ((i + Math.random()) * length) / RANDOM_PHOTOS + 5000,
      ),
    ];
    const began = performance.now();
    let next = 0;

    function look() {
      const now = performance.now();
      const hidden = document.hidden;
      const away = !hidden && !document.hasFocus();
      const windowed = !document.fullscreenElement;
      const { camera: cam } = latest.current;
      const sample = seen.current.sample;
      const off =
        !!cam &&
        (cam.broken ||
          !cam.stage?.stream ||
          (!hidden && now - seen.current.at > STALE));
      const covered =
        !!cam && !off && !!sample && !sample.count && sample.luma < 20;
      const states: [SignType, boolean][] = [
        ['TAB_HIDDEN', hidden],
        ['FOCUS_LOST', away],
        ['FULLSCREEN_EXIT', windowed],
        ['SECOND_SCREEN', secondScreen() === true],
        ['CAMERA_OFF', off],
        ['CAMERA_COVERED', covered],
        [
          'FACE_ABSENT',
          !!cam && !off && !covered && !hidden && sample?.count === 0,
        ],
        [
          'MULTIPLE_FACES',
          !!cam && !off && !hidden && (sample?.count ?? 0) > 1,
        ],
      ];
      const before = log.size;
      for (const [type, on] of states)
        if (
          log.set(type, on, now) &&
          photographed.includes(type) &&
          shots < EVENT_PHOTOS
        ) {
          shots++;
          void shoot(type);
        }
      if (log.size > before) void send();
      setCover(
        hidden || away
          ? 'PAGE'
          : windowed
            ? 'FULLSCREEN'
            : off || log.isOpen('CAMERA_COVERED')
              ? 'CAMERA'
              : null,
      );
      if (cam && next < plan.length && now - began >= plan[next])
        void shoot(next++ ? 'RANDOM' : 'START');
    }
    const act = (type: SignType) => (e: Event) => {
      e.preventDefault();
      log.pulse(type, performance.now());
      void send();
    };
    const copy = act('COPY');
    const paste = act('PASTE');
    const menu = act('CONTEXT_MENU');
    const print = act('PRINT');
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') print(e);
    };
    const events: [EventTarget, string, EventListener][] = [
      [document, 'visibilitychange', look],
      [window, 'blur', look],
      [window, 'focus', look],
      [document, 'fullscreenchange', look],
      [document, 'copy', copy],
      [document, 'cut', copy],
      [document, 'paste', paste],
      [document, 'contextmenu', menu],
      [document, 'keydown', keys as EventListener],
      [window, 'beforeprint', print],
    ];
    for (const [target, name, handler] of events)
      target.addEventListener(name, handler);
    seen.current.at = performance.now();
    const eye = setInterval(look, 500);
    const beat = setInterval(() => void send(), BEAT);
    look();
    return () => {
      clearInterval(eye);
      clearInterval(beat);
      for (const [target, name, handler] of events)
        target.removeEventListener(name, handler);
    };
  }, [call, log, minutes, send, session]);

  /** Sends what is left before the test is submitted. */
  const finish = useCallback(async () => {
    await sending.current;
    if (log.size) await send();
  }, [log, send]);
  return { cover, finish };
}
