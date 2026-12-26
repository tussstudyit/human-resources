'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import {
  advance,
  blockTelemetry,
  inspect,
  outline,
  type Box,
  type Sample,
} from './vision';
import {
  captureRectangularFrame,
  getCameraErrorMessage,
  requestCameraStream,
} from '@/lib/camera-permission';

export type StageState = {
  stream?: MediaStream;
  sample?: Sample;
  /** The candidate is framed, lit and has blinked. */
  ready: boolean;
  /** A small JPEG of the current picture, or null when there is none. */
  capture: () => Promise<Blob | null>;
};
const noPhoto = async () => null;
/** The shared texts offer a photo from the device, which a test cannot take. */
function cameraProblem(error: unknown) {
  const name = error instanceof Error ? error.name : '';
  if (
    /^(NotAllowed|PermissionDenied|Security|NotReadable|TrackStart)Error$/.test(
      name,
    )
  )
    return getCameraErrorMessage(error);
  return /^(Devices)?NotFoundError$/.test(name)
    ? 'Không tìm thấy camera. Hãy kết nối camera rồi thử lại.'
    : 'Không mở được camera. Hãy kiểm tra thiết bị rồi thử lại.';
}
export default function CameraStage({
  close,
  interval = 85,
  compact = false,
  children,
}: {
  close: (message?: string) => void;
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
      playing = false,
      model: FaceLandmarker | undefined,
      media: MediaStream | undefined,
      timer = 0;
    const fail = () => {
      if (!stopped)
        exit.current('Camera bị gián đoạn. Hãy kiểm tra thiết bị rồi thử lại.');
    };
    async function start() {
      media = await requestCameraStream({
        facingMode: 'user',
        width: 640,
        height: 480,
      });
      if (stopped) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      media.getTracks().forEach((t) => (t.onended = fail));
      player.srcObject = media;
      player.setAttribute('playsinline', 'true');
      player.setAttribute('webkit-playsinline', 'true');
      await player.play();
      playing = true;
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
        const shot = await captureRectangularFrame(player, {
          // The whole picture, because the warnings are about all of it.
          aspectRatio: player.videoWidth / player.videoHeight,
          maxWidth: 320,
          quality: 0.6,
        });
        return shot ? shot.blob : null;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 36;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      // Chrome may cut a wide camera to the size we ask for. MediaPipe misses
      // that cut when it reads the video itself, and finds the face elsewhere.
      const picture = document.createElement('canvas');
      const paint = picture.getContext('2d')!;
      let prev = -1;
      let seen = 0;
      timer = window.setInterval(() => {
        if (performance.now() - seen < every.current) return;
        seen = performance.now();
        if (!model || player.readyState < 2 || prev === player.currentTime)
          return;
        prev = player.currentTime;
        try {
          const { videoWidth: width, videoHeight: height } = player;
          if (picture.width !== width || picture.height !== height) {
            picture.width = width;
            picture.height = height;
          }
          paint.drawImage(player, 0, 0, width, height);
          const result = model.detectForVideo(picture, performance.now());
          ctx.drawImage(picture, 0, 0, 48, 36);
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
            old.width === width && old.height === height
              ? old
              : { width, height },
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
          playing
            ? 'Chưa tải được phần nhận diện khuôn mặt. Hãy kiểm tra mạng rồi thử lại.'
            : cameraProblem(e),
        );
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      model?.close();
      media?.getTracks().forEach((t) => t.stop());
      player.srcObject = null;
    };
  }, []);
  return (
    <>
      <div className="relative aspect-4/3 w-full overflow-hidden rounded-lg bg-slate-950">
        <video
          className="h-full w-full object-cover -scale-x-100"
          ref={video}
          muted
          playsInline
          autoPlay
        />
        {!compact && (
          <div className="pointer-events-none absolute inset-[8%] border-2 border-emerald-400/75">
            <span className="absolute -top-0.5 -left-0.5 h-4 w-4 border-t-4 border-l-4 border-emerald-300" />
            <span className="absolute -top-0.5 -right-0.5 h-4 w-4 border-t-4 border-r-4 border-emerald-300" />
            <span className="absolute -bottom-0.5 -left-0.5 h-4 w-4 border-b-4 border-l-4 border-emerald-300" />
            <span className="absolute -bottom-0.5 -right-0.5 h-4 w-4 border-b-4 border-r-4 border-emerald-300" />
          </div>
        )}
        <svg
          aria-hidden
          data-testid="face-frame"
          className="pointer-events-none absolute inset-0 size-full -scale-x-100"
          viewBox={`0 0 ${view.width} ${view.height}`}
          preserveAspectRatio="xMidYMid slice"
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
                      : stage === 3
                        ? 'Đã ghi nhận chớp mắt'
                        : stage === 2
                          ? 'Mở mắt'
                          : 'Nhìn thẳng rồi chớp mắt chậm'}
          </div>
        )}
      </div>
      {sample && !compact && (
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
