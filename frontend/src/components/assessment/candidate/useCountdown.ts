import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Seconds left, counted from what the server said. It uses the monotonic clock,
 * so changing the computer's time does nothing; the server decides anyway.
 */
export function useCountdown(remainingMs: number, ended: () => void) {
  const end = useRef(0);
  const [seconds, setSeconds] = useState(Math.ceil(remainingMs / 1000));
  const onEnd = useRef(ended);
  const initial = useRef(remainingMs);
  useEffect(() => {
    onEnd.current = ended;
  });
  const sync = useCallback((ms: number) => {
    end.current = performance.now() + ms;
    setSeconds(Math.max(0, Math.ceil(ms / 1000)));
  }, []);
  useEffect(() => {
    end.current = performance.now() + initial.current;
    let done = false;
    const timer = setInterval(() => {
      const left = Math.ceil((end.current - performance.now()) / 1000);
      setSeconds(Math.max(0, left));
      if (left > 0) done = false;
      else if (!done) {
        done = true;
        onEnd.current();
      }
    }, 250);
    return () => clearInterval(timer);
  }, []);
  return { seconds, sync };
}
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
