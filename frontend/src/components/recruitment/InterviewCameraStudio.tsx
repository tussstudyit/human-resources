'use client';
import { useEffect, useState } from 'react';
import { Camera, CheckCircle2 } from 'lucide-react';
import { API_URL } from '@/lib/api';
import { button } from './vision';
import CameraStage from './CameraStage';
import VideoIntroRecorder from './VideoIntroRecorder';
import type { Clip } from './useClipRecorder';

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
  const [recording, setRecording] = useState(false);
  return (
    <>
      <p className="text-sm">
        Hãy giới thiệu một dự án bạn đã làm. Bạn đảm nhận việc gì và kết quả ra
        sao?
      </p>
      <CameraStage close={close} recording={recording}>
        {({ stream, sample, ready }) =>
          stream && (
            <VideoIntroRecorder
              stream={stream}
              ready={ready}
              sample={sample}
              started={() => setRecording(true)}
              done={done}
              close={close}
            />
          )
        }
      </CameraStage>
      <button
        onClick={() => close()}
        className="block min-h-11 text-sm font-semibold text-slate-600"
      >
        Hủy và tắt camera
      </button>
    </>
  );
}
