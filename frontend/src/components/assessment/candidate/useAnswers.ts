import { useCallback, useEffect, useRef, useState } from 'react';
import type { StartedTest } from '@/types/assessment';
import { TestError, type TestCall } from './testApi';

/** Saves each choice at once and keeps trying while the network is down. */
export function useAnswers(
  started: StartedTest,
  call: TestCall,
  stopped: (error: TestError) => void,
) {
  const [choices, setChoices] = useState(() =>
    started.questions.map((q) => q.choice),
  );
  const [unsaved, setUnsaved] = useState(0);
  const [offline, setOffline] = useState(false);
  const pending = useRef(new Map<number, { choice: number; at: number }>());
  const running = useRef<Promise<void>>(undefined);
  const alive = useRef(true);
  const onStop = useRef(stopped);
  useEffect(() => {
    onStop.current = stopped;
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const flush = useCallback(() => {
    running.current ??= (async () => {
      while (alive.current && pending.current.size) {
        const [position, chosen] = pending.current.entries().next().value!;
        try {
          await call(
            'PUT',
            '/answers/' + position,
            {
              choice: chosen.choice,
              ago: Math.round(performance.now() - chosen.at),
            },
            started.session,
          );
          // A newer choice may have arrived while this one was on its way.
          if (pending.current.get(position) === chosen)
            pending.current.delete(position);
          if (alive.current) setOffline(false);
        } catch (e) {
          const error = e as TestError;
          if (!error.temporary) {
            pending.current.clear();
            if (alive.current) onStop.current(error);
          } else {
            if (alive.current) setOffline(true);
            await new Promise((r) => setTimeout(r, 2000));
          }
        }
        if (alive.current) setUnsaved(pending.current.size);
      }
    })().finally(() => {
      // Not inside the loop: with nothing to save it would run before ??= does,
      // and the finished promise would block every later save.
      running.current = undefined;
    });
    return running.current;
  }, [call, started.session]);
  const choose = (position: number, choice: number) => {
    setChoices((old) => old.map((c, i) => (i === position ? choice : c)));
    pending.current.set(position, { choice, at: performance.now() });
    setUnsaved(pending.current.size);
    void flush();
  };
  return { choices, choose, flush, unsaved, offline };
}
