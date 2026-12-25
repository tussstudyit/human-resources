'use client';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import {
  advance,
  blockTelemetry,
  inspect,
  outline,
  type Box,
  type Sample,
} from './vision';

export type StageState = {
  stream?: MediaStream;
  sample?: Sample;
  /** The candidate is framed, lit and has blinked. */
  ready: boolean;
  /** A small JPEG of the current picture, or null when there is none. */
  capture: () => Promise<Blob | null>;
};
const noPhoto = async () => null;
export default function CameraStage({
  close,
  recording = false,
  hidden = false,
  audio = true,
  interval = 85,
  compact = false,
  children,
}: {
  close: (message?: string) => void;
  recording?: boolean;
  hidden?: boolean;
  audio?: boolean;
  /** Milliseconds between two looks at the picture. */
  interval?: number;
  /** Only the picture, without hints. */
  compact?: boolean;
  children: (state: StageState) => ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const exit = useRef(close);
  const every = useRef(interval);
  useEffect(() => {
    every.current = interval;
  }, [interval]);
  const [stream, setStream] = useState<MediaStream>();
  const [capture, setCapture] = useState<StageState['capture']>(() => noPhoto);
  const [sample, setSample] = useState<Sample>();
  const [stage, setStage] = useState(0);
  const [view, setView] = useState({ width: 640, height: 480 });
  const [boxes, setBoxes] = useState<Box[]>([]);
  useEffect(() => {
    const player = video.current!;
    let stopped = false,
      model: FaceLandmarker | undefined,
      media: MediaStream | undefined,
      timer = 0;
    const fail = () => {
      if (!stopped)
        exit.current(
          audio
            ? 'Camera hoặc mic bị gián đoạn. Hãy kiểm tra thiết bị rồi thử lại.'
            : 'Camera bị gián đoạn. Hãy kiểm tra thiết bị rồi thử lại.',
        );
    };
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia || (audio && !window.MediaRecorder))
        throw Error();
      media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio,
      });
      if (stopped) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      media.getTracks().forEach((t) => (t.onended = fail));
      player.srcObject = media;
      await player.play();
      blockTelemetry();
      const { FilesetResolver, FaceLandmarker } =
        await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks('/interview');
      if (stopped) return;
      model = await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: '/interview/face_landmarker.task' },
        runningMode: 'VIDEO',
        numFaces: 2,
        outputFaceBlendshapes: true,
      });
      if (stopped) {
        model.close();
        return;
      }
      setStream(media);
      setCapture(() => async () => {
        if (!player.videoWidth || player.readyState < 2) return null;
        const photo = document.createElement('canvas');
        photo.width = 320;
        photo.height = Math.round((320 * player.videoHeight) / player.videoWidth);
        photo
          .getContext('2d')!
          .drawImage(player, 0, 0, photo.width, photo.height);
        return new Promise<Blob | null>((done) =>
          photo.toBlob(done, 'image/jpeg', 0.6),
        );
      });
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 36;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      let prev = -1;
      let seen = 0;
      timer = window.setInterval(() => {
        if (performance.now() - seen < every.current) return;
        seen = performance.now();
        if (!model || player.readyState < 2 || prev === player.currentTime)
          return;
        prev = player.currentTime;
        try {
          const result = model.detectForVideo(player, performance.now());
          ctx.drawImage(player, 0, 0, 48, 36);
          const pixels = ctx.getImageData(0, 0, 48, 36).data;
          let sum = 0;
          for (let i = 0; i < pixels.length; i += 4)
            sum +=
              pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
          const eyes =
            result.faceBlendshapes[0]?.categories.filter((c) =>
              c.categoryName.startsWith('eyeBlink'),
            ) || [];
          const s = inspect(
            result.faceLandmarks,
            (sum * 4) / pixels.length,
            eyes.length === 2 ? Math.min(...eyes.map((c) => c.score)) : 0,
          );
          setSample(s);
          setBoxes(result.faceLandmarks.map(outline));
          setView((old) =>
            old.width === player.videoWidth && old.height === player.videoHeight
              ? old
              : { width: player.videoWidth, height: player.videoHeight },
          );
          setStage((old) => advance(old, s));
        } catch {
          fail();
        }
      }, 85);
    }
    start().catch((e) => {
      if (!stopped)
        exit.current(
          e?.name === 'NotAllowedError'
            ? `Hãy cho phép sử dụng camera${audio ? ' và mic' : ''} trong trình duyệt.`
            : `Không mở được thiết bị hoặc mô hình. Hãy dùng HTTPS hoặc localhost và kiểm tra quyền camera${audio ? ', mic' : ''}.`,
        );
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      model?.close();
      media?.getTracks().forEach((t) => t.stop());
      player.srcObject = null;
    };
  }, [audio]);
  return (
    <>
      <div
        className={
          (hidden ? 'hidden ' : '') +
          'relative overflow-hidden rounded-xl bg-slate-950'
        }
      >
        <video
          className="max-h-80 w-full -scale-x-100"
          ref={video}
          muted
          playsInline
          autoPlay
        />
        <svg
          aria-hidden
          data-testid="face-frame"
          className="pointer-events-none absolute inset-0 size-full -scale-x-100"
          viewBox={`0 0 ${view.width} ${view.height}`}
          preserveAspectRatio="xMidYMid meet"
        >
          {boxes.map((box, i) => (
            <rect
              key={i}
              x={box.x * view.width}
              y={box.y * view.height}
              width={box.width * view.width}
              height={box.height * view.height}
              rx={12}
              fill="none"
              strokeWidth={4}
              stroke={
                boxes.length > 1
                  ? '#f43f5e'
                  : sample?.center && sample.light
                    ? '#34d399'
                    : '#fbbf24'
              }
            />
          ))}
        </svg>
        {!compact && (
        <div className="absolute top-3 left-3 rounded-lg bg-black/80 px-3 py-1 text-sm text-white">
          {!sample
            ? 'Đang chuẩn bị camera…'
            : !sample.count
              ? 'Không thấy khuôn mặt'
              : sample.count > 1
                ? 'Có nhiều khuôn mặt'
                : !sample.light
                  ? 'Hãy điều chỉnh ánh sáng'
                  : !sample.center
                    ? 'Đưa mặt vào giữa khung'
                    : recording
                      ? 'Đang theo dõi khung hình'
                      : stage === 3
                        ? 'Đã ghi nhận chớp mắt'
                        : stage === 2
                          ? 'Mở mắt'
                          : 'Nhìn thẳng rồi chớp mắt chậm'}
        </div>
        )}
      </div>
      {sample && !hidden && !compact && (
        <div className="flex flex-wrap gap-3 text-sm">
          <span>{sample.count > 1 ? '2+' : sample.count} khuôn mặt</span>
          <span>{sample.light ? 'Đủ sáng' : 'Ánh sáng chưa đạt'}</span>
          <span>{sample.center ? 'Trong khung' : 'Kiểm tra khung hình'}</span>
        </div>
      )}
      {children({ stream, sample, ready: stage === 3, capture })}
    </>
  );
}
