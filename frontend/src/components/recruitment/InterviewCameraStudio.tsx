'use client';
import { useEffect, useRef, useState } from 'react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { Camera, CheckCircle2 } from 'lucide-react';
import { API_URL } from '@/lib/api';
import {
  advance,
  blockTelemetry,
  button,
  inspect,
  outline,
  type Box,
  type Sample,
  type Stats,
} from './vision';
import VideoIntroRecorder from './VideoIntroRecorder';

type Clip = { blob: Blob; stats: Stats };
export default function InterviewCameraStudio({
  id,
  token,
}: {
  id: string;
  token: string;
}) {
  const [open, setOpen] = useState(false);
  const [clip, setClip] = useState<Clip>();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!clip) return;
    return () => URL.revokeObjectURL(url);
  }, [clip, url]);
  async function send() {
    if (!clip || busy) return;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append(
        'video',
        clip.blob,
        'intro.' + (clip.blob.type.includes('mp4') ? 'mp4' : 'webm'),
      );
      body.append(
        'metrics',
        JSON.stringify({
          ...clip.stats,
          blink: true,
          lightingOk: true,
          consent: true,
        }),
      );
      const res = await fetch(
        API_URL + '/recruitment/candidates/' + id + '/vision-check',
        { method: 'POST', headers: { 'X-Tracking-Token': token }, body },
      );
      if (!res.ok)
        throw new Error(
          res.status === 413
            ? 'Video vượt giới hạn 16 MiB. Hãy quay ngắn hơn.'
            : res.status === 429
              ? 'Bạn gửi quá nhanh. Hãy thử lại sau một phút.'
              : (await res.json().catch(() => null))?.message ||
                'Không gửi được video. Kiểm tra lại liên kết.',
        );
      setSent(true);
      setClip(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể kết nối máy chủ.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className={
        (open || clip ? 'relative z-[60] ' : '') +
        'space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm'
      }
    >
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Camera className="text-rose-700" />
        Phòng phỏng vấn
      </h2>
      {sent ? (
        <p role="status" className="flex gap-2 text-emerald-800">
          <CheckCircle2 />
          Đã gửi video và báo cáo cho bộ phận tuyển dụng.
        </p>
      ) : clip ? (
        <>
          <video
            className="w-full rounded-xl bg-black max-h-80"
            src={url}
            controls
            playsInline
          />
          <p className="text-sm">
            Nhìn về camera{' '}
            {Math.round((100 * clip.stats.forward) / clip.stats.samples)}% ·
            Khung ổn định{' '}
            {Math.round((100 * clip.stats.stable) / clip.stats.samples)}% · Vắng
            mặt {clip.stats.absent} mẫu · Nhiều khuôn mặt {clip.stats.multiple}{' '}
            mẫu.
          </p>
          <p className="text-sm">
            Khi bấm gửi, bạn đồng ý chia sẻ video có tiếng, ảnh đầu video và các
            chỉ số camera với HR và quản lý. Các chỉ số không quyết định kết quả
            ứng tuyển.
          </p>
          <div className="flex flex-wrap gap-3">
            <button className={button} disabled={busy} onClick={send}>
              {busy ? 'Đang gửi…' : 'Đồng ý và gửi hồ sơ video'}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                setClip(undefined);
                setError('');
                setOpen(true);
              }}
            >
              Quay lại
            </button>
            <button
              disabled={busy}
              onClick={() => {
                setClip(undefined);
                setError('');
              }}
            >
              Hủy bản quay
            </button>
          </div>
        </>
      ) : open ? (
        <Session
          close={(message = '') => {
            setError(message);
            setOpen(false);
          }}
          done={(c) => {
            setUrl(URL.createObjectURL(c.blob));
            setClip(c);
            setOpen(false);
          }}
        />
      ) : (
        <>
          <p className="text-sm leading-6">
            Tùy chọn · Quay 30–60 giây có tiếng. Camera kiểm tra ánh sáng, số
            khuôn mặt và thao tác chớp mắt ngay trên thiết bị. Chỉ gửi dữ liệu
            sau khi bạn xem lại và đồng ý.
          </p>
          <button
            className={button}
            onClick={() => {
              setError('');
              setOpen(true);
            }}
          >
            Kiểm tra camera và mic
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-800">
          {error}
        </p>
      )}
    </section>
  );
}
function Session({
  close,
  done,
}: {
  close: (message?: string) => void;
  done: (c: Clip) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const exit = useRef(close);
  const [stream, setStream] = useState<MediaStream>();
  const [sample, setSample] = useState<Sample>();
  const [stage, setStage] = useState(0);
  const [view, setView] = useState({ width: 640, height: 480 });
  const [recording, setRecording] = useState(false);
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
          'Camera hoặc mic bị gián đoạn. Hãy kiểm tra thiết bị rồi thử lại.',
        );
    };
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw Error();
      media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: true,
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
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 36;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      let prev = -1;
      timer = window.setInterval(() => {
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
            ? 'Hãy cho phép sử dụng camera và mic trong trình duyệt.'
            : 'Không mở được thiết bị hoặc mô hình. Hãy dùng HTTPS hoặc localhost và kiểm tra quyền camera, mic.',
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
      <p className="text-sm">
        Hãy giới thiệu một dự án bạn đã làm. Bạn đảm nhận việc gì và kết quả ra
        sao?
      </p>
      <div className="relative overflow-hidden rounded-xl bg-slate-950">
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
      </div>
      {sample && (
        <div className="flex flex-wrap gap-3 text-sm">
          <span>{sample.count > 1 ? '2+' : sample.count} khuôn mặt</span>
          <span>{sample.light ? 'Đủ sáng' : 'Ánh sáng chưa đạt'}</span>
          <span>{sample.center ? 'Trong khung' : 'Kiểm tra khung hình'}</span>
        </div>
      )}
      {stream && (
        <VideoIntroRecorder
          stream={stream}
          ready={stage === 3}
          sample={sample}
          started={() => setRecording(true)}
          done={done}
          close={close}
        />
      )}
      <button
        onClick={() => close()}
        className="block min-h-11 text-sm font-semibold text-slate-600"
      >
        Hủy và tắt camera
      </button>
    </>
  );
}
