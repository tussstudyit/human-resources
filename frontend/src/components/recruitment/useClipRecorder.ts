'use client';
import { useEffect, useRef, useState } from 'react';
import { add, emptyStats, type Sample, type Stats } from './vision';

export type Clip = { blob: Blob; stats: Stats };
const MAX_BYTES = 16 * 1024 ** 2;
/** Long answers get a lower bitrate so that the upload stays under the limit. */
export function videoBitrate(maxSeconds: number) {
  return Math.min(
    1100000,
    Math.floor((13 * 1024 ** 2 * 8) / maxSeconds) - 96000,
  );
}
export function useClipRecorder({
  stream,
  sample,
  maxSeconds,
  done,
  close,
}: {
  stream: MediaStream;
  sample?: Sample;
  maxSeconds: number;
  done: (clip: Clip) => void;
  close: (message: string) => void;
}) {
  const recorder = useRef<MediaRecorder | null>(null);
  const stats = useRef(emptyStats());
  const last = useRef<Sample | undefined>(undefined);
  const clock = useRef(0);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [display, setDisplay] = useState(emptyStats);
  useEffect(
    () => () => {
      clearInterval(clock.current);
      const current = recorder.current;
      if (current) {
        current.onstop = null;
        current.onerror = null;
        if (current.state !== 'inactive') current.stop();
      }
    },
    [],
  );
  useEffect(() => {
    if (sample && recorder.current?.state === 'recording') {
      add(stats.current, sample, last.current);
      last.current = sample;
    }
  }, [sample]);
  function start() {
    try {
      const mimeType = [
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ].find((t) => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw Error();
      const r = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: videoBitrate(maxSeconds),
        audioBitsPerSecond: 96000,
      });
      recorder.current = r;
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onerror = () => {
        r.onstop = null;
        close('Ghi hình bị gián đoạn. Hãy thử lại.');
      };
      r.onstop = () => {
        clearInterval(clock.current);
        const blob = new Blob(chunks, { type: mimeType });
        if (!blob.size || blob.size > MAX_BYTES || stats.current.samples < 10) {
          close('Bản quay trống, quá lớn hoặc thiếu mẫu. Hãy thử lại.');
          return;
        }
        done({ blob, stats: stats.current });
      };
      r.start(1000);
      setSeconds(0);
      const startTime = performance.now();
      clock.current = window.setInterval(() => {
        const elapsed = (performance.now() - startTime) / 1000;
        setDisplay({ ...stats.current });
        setSeconds(Math.min(maxSeconds, Math.floor(elapsed)));
        if (elapsed >= maxSeconds && r.state === 'recording') r.stop();
      }, 100);
      return true;
    } catch {
      close(
        'Trình duyệt không hỗ trợ định dạng quay. Hãy thử Chrome hoặc Edge.',
      );
      return false;
    }
  }
  function stop() {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }
  return { seconds, stats: display, start, stop };
}
