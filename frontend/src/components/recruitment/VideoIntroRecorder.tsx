'use client';
import { button, percent, type Sample } from './vision';
import { useClipRecorder, type Clip } from './useClipRecorder';
type Props = {
  stream: MediaStream;
  ready: boolean;
  sample?: Sample;
  started?: () => void;
  done: (clip: Clip) => void;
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
  const {
    seconds,
    stats: s,
    start,
    stop,
  } = useClipRecorder({ stream, sample, maxSeconds: 60, done, close });

  return seconds === null ? (
    <button className={button} disabled={!ready} onClick={() => start() && started?.()}>
      Bắt đầu quay · 30–60 giây
    </button>
  ) : (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <b className="text-rose-700">● Đang quay · {seconds}/60 giây</b>
        <button
          className={button}
          disabled={seconds < 30}
          onClick={stop}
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
