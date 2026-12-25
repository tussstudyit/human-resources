'use client';
import { useEffect, useRef, useState } from 'react';
import {
  add,
  button,
  emptyStats,
  percent,
  type Sample,
  type Stats,
} from './vision';
type Props = {
  stream: MediaStream;
  ready: boolean;
  sample?: Sample;
  started?: () => void;
  done: (clip: { blob: Blob; stats: Stats }) => void;
  close: (message: string) => void;
};
export default function VideoIntroRecorder({
  stream,
  ready,
  sample,
  started,
  done,
  close,
}: Props) {
  const recorder = useRef<MediaRecorder | null>(null);
  const stats = useRef(emptyStats());
  const last = useRef<Sample | undefined>(undefined);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [s, setDisplay] = useState(emptyStats);
  const clock = useRef(0);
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
  function handleRecord() {
    try {
      const mimeType = [
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ].find((t) => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw Error();
      const r = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 1100000,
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
        if (
          !blob.size ||
          blob.size > 16 * 1024 ** 2 ||
          stats.current.samples < 10
        ) {
          close('Bản quay trống, quá lớn hoặc thiếu mẫu. Hãy thử lại.');
          return;
        }
        done({ blob, stats: stats.current });
      };
      r.start(1000);
      setSeconds(0);
      started?.();
      const startTime = performance.now();
      clock.current = window.setInterval(() => {
        const elapsed = (performance.now() - startTime) / 1000;
        setDisplay({ ...stats.current });
        setSeconds(Math.min(60, Math.floor(elapsed)));
        if (elapsed >= 60 && r.state === 'recording') r.stop();
      }, 100);
    } catch {
      close(
        'Trình duyệt không hỗ trợ định dạng quay. Hãy thử Chrome hoặc Edge.',
      );
    }
  }

  return seconds === null ? (
    <button className={button} disabled={!ready} onClick={handleRecord}>
      Bắt đầu quay · 30–60 giây
    </button>
  ) : (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <b className="text-rose-700">● Đang quay · {seconds}/60 giây</b>
        <button
          className={button}
          disabled={seconds < 30}
          onClick={() => {
            if (recorder.current?.state === 'recording')
              recorder.current.stop();
          }}
        >
          Dừng và xem lại
        </button>
      </div>
      {(
        [
          ['Nhìn về camera', s.forward],
          ['Khung hình ổn định', s.stable],
        ] as const
      ).map(([name, n]) => (
        <div key={name}>
          {name} · {percent(n, s.samples)}
          <progress
            aria-label={name}
            className="block w-full accent-teal-600"
            value={n}
            max={s.samples || 1}
          />
        </div>
      ))}
      <p>
        Ước tính theo mẫu hình ảnh · Vắng mặt {s.absent} mẫu · Nhiều khuôn mặt{' '}
        {s.multiple} mẫu
      </p>
    </div>
  );
}
