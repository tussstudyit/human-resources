'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  SwitchCamera,
} from 'lucide-react';
import { api } from '@/lib/api';

export interface ScannedCertificationRecord {
  id: string;
  name: string;
  issuer: string | null;
  issueDate: string;
  expirationDate: string | null;
  credentialId: string | null;
  imageUrl: string | null;
  verificationMode: string;
  approvalStatus: string;
}

interface CertCameraScannerProps {
  onCertificationScanned?: (cert: ScannedCertificationRecord) => void;
}

export const CertCameraScanner: React.FC<CertCameraScannerProps> = ({
  onCertificationScanned,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment',
  );
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [engineUsed, setEngineUsed] = useState<string | null>(null);

  const [scannedCertId, setScannedCertId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [issuer, setIssuer] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [credentialId, setCredentialId] = useState('');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [stopCamera, previewUrl]);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      setError(null);
      stopCamera();
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          'Trình duyệt không hỗ trợ mở Camera trực tiếp. Bạn có thể chọn ảnh chụp chứng chỉ từ thiết bị.',
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          },
          audio: false,
        });
        streamRef.current = stream;
        setCameraActive(true);
        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            void videoRef.current.play().catch(() => {});
          }
        });
      } catch {
        setError(
          'Không thể mở Camera (chưa cấp quyền hoặc không tìm thấy thiết bị). Hãy chọn ảnh chụp chứng chỉ từ máy.',
        );
      }
    },
    [facingMode, stopCamera],
  );

  const toggleFacing = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      void startCamera(next);
    }
  };

  const setPhoto = (blob: Blob) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(blob);
    setPreviewUrl(URL.createObjectURL(blob));
    setScannedCertId(null);
    setNotice(null);
    setError(null);
  };

  const captureSnapshot = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92),
    );
    if (blob) {
      setPhoto(blob);
      stopCamera();
    }
  };

  const handleFilePick = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP).');
      return;
    }
    setPhoto(file);
  };

  const handleRunVisionScan = async () => {
    if (!capturedBlob || isScanning) return;
    setIsScanning(true);
    setError(null);
    setNotice(null);

    try {
      const formData = new FormData();
      formData.append('image', capturedBlob, 'certificate_scan.jpg');

      const res = await api.post('/training/certifications/scan-camera', formData, {
        headers: { 'Content-Type': undefined },
        timeout: 35000,
      });

      const data = res.data;
      const cert: ScannedCertificationRecord = data.certification;
      const ext = data.extracted || {};

      setScannedCertId(cert.id);
      setName(ext.name || cert.name || '');
      setIssuer(ext.issuer || cert.issuer || '');
      setIssueDate(
        ext.issueDate ||
          (cert.issueDate ? String(cert.issueDate).slice(0, 10) : ''),
      );
      setExpirationDate(
        ext.expirationDate ||
          (cert.expirationDate ? String(cert.expirationDate).slice(0, 10) : ''),
      );
      setCredentialId(ext.credentialId || cert.credentialId || '');
      setEngineUsed(data.engine || 'ollama-vision');
      setNotice(
        data.message ||
          'Đã quét chứng chỉ và tạo đề xuất chờ HR duyệt bán tự động. Bạn có thể rà soát lại thông tin bên dưới.',
      );

      if (onCertificationScanned) {
        onCertificationScanned({
          ...cert,
          issueDate: ext.issueDate || String(cert.issueDate).slice(0, 10),
          expirationDate:
            ext.expirationDate ||
            (cert.expirationDate
              ? String(cert.expirationDate).slice(0, 10)
              : null),
        });
      }
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'Không thể quét ảnh chứng chỉ. Vui lòng thử lại hoặc kiểm tra đăng nhập.',
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleSaveRefinements = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scannedCertId || isSaving) return;
    setIsSaving(true);
    setError(null);

    try {
      const res = await api.patch(`/training/certifications/${scannedCertId}`, {
        name: name.trim(),
        issuer: issuer.trim() || undefined,
        issueDate: issueDate || undefined,
        expirationDate: expirationDate || null,
        credentialId: credentialId.trim() || null,
      });

      const updated: ScannedCertificationRecord = res.data;
      setNotice(
        'Đã cập nhật thông tin chứng chỉ! Hồ sơ đang chờ HR đối chiếu ảnh gốc và phê duyệt.',
      );
      if (onCertificationScanned) {
        onCertificationScanned({
          ...updated,
          issueDate: String(updated.issueDate).slice(0, 10),
          expirationDate: updated.expirationDate
            ? String(updated.expirationDate).slice(0, 10)
            : null,
        });
      }
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'Không thể lưu chỉnh sửa thông tin chứng chỉ.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    stopCamera();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(null);
    setPreviewUrl(null);
    setScannedCertId(null);
    setEngineUsed(null);
    setName('');
    setIssuer('');
    setIssueDate('');
    setExpirationDate('');
    setCredentialId('');
    setError(null);
    setNotice(null);
  };

  return (
    <section
      aria-label="Quét chứng chỉ bằng Camera"
      className="rounded-2xl border border-indigo-200 bg-white p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="flex items-start gap-2.5">
          <div className="rounded-xl bg-indigo-600 p-2 text-white">
            <Award className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Quét Chứng Chỉ / Bằng Cấp bằng Camera (Local Vision AI)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chụp ảnh chứng chỉ AWS, TOEIC, IELTS, CKA, Scrum hoặc Bằng Đại học. Local Vision (qwen2.5vl:3b / OCR) tự đọc tên, hạn dùng & mã chứng chỉ rồi chuyển Cổng HR duyệt bán tự động.
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>0% API Key ngoài</span>
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      {/* Camera Live Feed */}
      {cameraActive && (
        <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="max-h-80 w-full object-contain"
          />
          <div className="pointer-events-none absolute inset-4 rounded-lg border-2 border-dashed border-amber-400/80" />
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2">
            <button
              type="button"
              onClick={() => void captureSnapshot()}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-lg hover:bg-emerald-700 cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              <span>Chụp ảnh chứng chỉ</span>
            </button>
            <button
              type="button"
              onClick={toggleFacing}
              title="Đổi camera"
              className="rounded-full bg-slate-800/85 p-2 text-white hover:bg-slate-700 cursor-pointer"
            >
              <SwitchCamera className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-full bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Capture / Upload Buttons */}
      {!cameraActive && !previewUrl && (
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void startCamera()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 cursor-pointer"
          >
            <Camera className="h-4 w-4" />
            <span>Mở Camera chụp chứng chỉ</span>
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <ImagePlus className="h-4 w-4 text-indigo-600" />
            <span>Chọn ảnh chứng chỉ từ máy</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="Chọn ảnh chứng chỉ từ thiết bị"
              onChange={(e) => {
                handleFilePick(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>
        </div>
      )}

      {/* Preview + Extracted Editable Form */}
      {previewUrl && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-2.5">
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
              <img
                src={previewUrl}
                alt="Ảnh chụp chứng chỉ gốc"
                className="max-h-72 w-full rounded-lg object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!scannedCertId && (
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => void handleRunVisionScan()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {isScanning ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Đang đọc chứng chỉ bằng Local Vision...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Quét Local Vision & Gửi HR duyệt</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                disabled={isScanning || isSaving}
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Chụp ảnh khác</span>
              </button>
            </div>
          </div>

          {/* Editable Form after scan */}
          <form onSubmit={handleSaveRefinements} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Thông tin trích xuất tự động (Có thể chỉnh sửa)
              </h3>
              {engineUsed && (
                <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-700 border border-indigo-200">
                  {engineUsed}
                </span>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                Tên chứng chỉ *
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: AWS Certified Solutions Architect"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-normal focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Đơn vị cấp
                <input
                  type="text"
                  value={issuer}
                  onChange={(e) => setIssuer(e.target.value)}
                  placeholder="VD: Amazon Web Services"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-normal focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Mã chứng chỉ (Credential ID)
                <input
                  type="text"
                  value={credentialId}
                  onChange={(e) => setCredentialId(e.target.value)}
                  placeholder="VD: AWS-SAA-12345"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-normal focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Ngày cấp *
                <input
                  type="date"
                  required
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-normal focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="text-xs font-semibold text-slate-700">
                Ngày hết hạn
                <input
                  type="date"
                  value={expirationDate}
                  onChange={(e) => setExpirationDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-normal focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </div>

            {scannedCertId ? (
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    <span>Lưu chỉnh sửa & Chờ HR duyệt</span>
                  </>
                )}
              </button>
            ) : (
              <p className="text-[11px] text-slate-500">
                Nhấn <strong>&ldquo;Quét Local Vision &amp; Gửi HR duyệt&rdquo;</strong> bên trái để AI tự điền các trường này từ ảnh chụp.
              </p>
            )}
          </form>
        </div>
      )}
    </section>
  );
};
