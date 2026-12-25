'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import {
  Camera,
  CheckCircle2,
  FilePlus2,
  ImagePlus,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  SwitchCamera,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { getBaseApiUrl } from '@/lib/api/recruitment';
import {
  type CameraPermissionState,
  captureRectangularFrame,
  getCameraErrorMessage,
  getCameraPermissionState,
  requestCameraPermission,
  requestCameraStream,
} from '@/lib/camera-permission';

export interface CvCameraScanResult {
  file: File;
  extractedFields: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  };
  engine: string;
  pageCount: number;
  warnings?: string[];
}

interface CapturedPage {
  id: string;
  previewUrl: string;
  blob: Blob;
  width: number;
  height: number;
}

interface CvCameraScannerProps {
  onScanComplete: (result: CvCameraScanResult) => void;
  disabled?: boolean;
}

/**
 * Browser-side document image enhancement using Canvas 2D:
 * increases contrast and subtly sharpens paper text for OCR / Vision clarity.
 */
export function enhanceDocumentCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const contrast = 1.32;
  const intercept = 128 * (1 - contrast) + 8;

  for (let i = 0; i < data.length; i += 4) {
    // Subtle desaturation towards crisp document look while preserving readability
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;

    const nr = r * 0.35 + luma * 0.65;
    const ng = g * 0.35 + luma * 0.65;
    const nb = b * 0.35 + luma * 0.65;

    data[i] = Math.max(0, Math.min(255, nr * contrast + intercept));
    data[i + 1] = Math.max(0, Math.min(255, ng * contrast + intercept));
    data[i + 2] = Math.max(0, Math.min(255, nb * contrast + intercept));
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Decode a base64 string into a Uint8Array safely in browser environments.
 */
function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Fallback client-side minimal PDF 1.4 packager when backend /cv/scan-camera is unreachable.
 */
async function buildFallbackPdfFile(pages: CapturedPage[]): Promise<File> {
  const encoder = new TextEncoder();
  const objects: Uint8Array[] = [
    encoder.encode(''),
    encoder.encode(''),
  ];
  const pageIds: number[] = [];

  for (const page of pages) {
    const jpegBytes = new Uint8Array(await page.blob.arrayBuffer());
    const w = Math.max(page.width || 1200, 1);
    const h = Math.max(page.height || 1600, 1);
    const pageW = 595;
    const pageH = 842;
    const scale = Math.min((pageW - 24) / w, (pageH - 24) / h);
    const drawW = Math.round(w * scale);
    const drawH = Math.round(h * scale);
    const ox = Math.round((pageW - drawW) / 2);
    const oy = Math.round((pageH - drawH) / 2);

    const imgHeader = encoder.encode(
      `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
    );
    const imgFooter = encoder.encode('\nendstream');
    const imgObj = new Uint8Array(
      imgHeader.length + jpegBytes.length + imgFooter.length,
    );
    imgObj.set(imgHeader, 0);
    imgObj.set(jpegBytes, imgHeader.length);
    imgObj.set(imgFooter, imgHeader.length + jpegBytes.length);
    objects.push(imgObj);
    const imgId = objects.length;

    const cmd = encoder.encode(
      `q ${drawW} 0 0 ${drawH} ${ox} ${oy} cm /Im0 Do Q\n`,
    );
    const contentHeader = encoder.encode(
      `<< /Length ${cmd.length} >>\nstream\n`,
    );
    const contentObj = new Uint8Array(
      contentHeader.length + cmd.length + imgFooter.length,
    );
    contentObj.set(contentHeader, 0);
    contentObj.set(cmd, contentHeader.length);
    contentObj.set(imgFooter, contentHeader.length + cmd.length);
    objects.push(contentObj);
    const contentId = objects.length;

    objects.push(
      encoder.encode(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    );
    pageIds.push(objects.length);
  }

  objects[0] = encoder.encode('<< /Type /Catalog /Pages 2 0 R >>');
  objects[1] = encoder.encode(
    `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`,
  );

  const chunks: Uint8Array[] = [encoder.encode('%PDF-1.4\n')];
  const offsets: number[] = [0];
  let offset = chunks[0].length;

  for (let i = 0; i < objects.length; i++) {
    offsets.push(offset);
    const head = encoder.encode(`${i + 1} 0 obj\n`);
    const tail = encoder.encode('\nendobj\n');
    chunks.push(head, objects[i], tail);
    offset += head.length + objects[i].length + tail.length;
  }

  const xrefStart = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(encoder.encode(xref));

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const blobParts: BlobPart[] = chunks.map((chunk) =>
    chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer,
  );
  return new File(blobParts, `cv_camera_scan_${stamp}.pdf`, {
    type: 'application/pdf',
  });
}

export const CvCameraScanner: React.FC<CvCameraScannerProps> = ({
  onScanComplete,
  disabled = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment',
  );
  const [permissionState, setPermissionState] =
    useState<CameraPermissionState>('prompt');
  const [requestingPerm, setRequestingPerm] = useState(false);
  const [enhanceText, setEnhanceText] = useState(true);
  const [pages, setPages] = useState<CapturedPage[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanBanner, setScanBanner] = useState<string | null>(null);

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
    let cancelled = false;
    void getCameraPermissionState().then((next) => {
      if (!cancelled && next !== 'prompt') {
        setPermissionState(next);
      }
    });
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [stopCamera]);

  const handleRequestPermission = async () => {
    setError(null);
    setScanBanner(null);
    setRequestingPerm(true);
    try {
      const res = await requestCameraPermission(facingMode);
      setPermissionState(res.state);
      if (res.granted) {
        setScanBanner(res.message);
      } else {
        setError(res.message);
      }
    } finally {
      setRequestingPerm(false);
    }
  };

  useEffect(() => {
    if (!cameraActive || !videoRef.current || !streamRef.current) return;
    const videoEl = videoRef.current;
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.setAttribute('playsinline', 'true');
    videoEl.setAttribute('webkit-playsinline', 'true');
    if (videoEl.srcObject !== streamRef.current) {
      videoEl.srcObject = streamRef.current;
    }
    void videoEl.play().catch(() => {});
  }, [cameraActive]);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      setError(null);
      stopCamera();
      try {
        const stream = await requestCameraStream({
          facingMode: mode,
          width: 1600,
          height: 1200,
        });
        setPermissionState('granted');
        streamRef.current = stream;
        setCameraActive(true);
      } catch (err) {
        const nextPerm = await getCameraPermissionState();
        setPermissionState(nextPerm === 'granted' ? 'denied' : nextPerm);
        setError(getCameraErrorMessage(err));
      }
    },
    [facingMode, stopCamera],
  );

  const toggleFacingMode = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      void startCamera(next);
    }
  };

  const captureFromVideo = async () => {
    if (!videoRef.current || pages.length >= 4) return;
    setError(null);
    const captured = await captureRectangularFrame(videoRef.current, {
      aspectRatio: 4 / 3,
      maxWidth: 1600,
      quality: 0.9,
      postProcess: enhanceText ? enhanceDocumentCanvas : undefined,
    });
    if (!captured) return;

    const previewUrl = URL.createObjectURL(captured.blob);
    setPages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        previewUrl,
        blob: captured.blob,
        width: captured.width,
        height: captured.height,
      },
    ]);
  };

  const handleImageUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);

    const remaining = Math.max(0, 4 - pages.length);
    const selected = Array.from(files).slice(0, remaining);

    for (const imgFile of selected) {
      if (!imgFile.type.startsWith('image/')) {
        setError('Vui lòng chỉ chọn tệp ảnh (JPG, PNG, WebP).');
        continue;
      }

      try {
        const processed = await processUploadedImage(imgFile, enhanceText);
        setPages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            ...processed,
          },
        ]);
      } catch {
        // Fallback when jsdom / headless browser cannot decode image onto canvas
        const previewUrl = URL.createObjectURL(imgFile);
        setPages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            previewUrl,
            blob: imgFile,
            width: 1240,
            height: 1754,
          },
        ]);
      }
    }
  };

  const removePage = (id: string) => {
    setPages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handlePackageAndScan = async () => {
    if (pages.length === 0 || isScanning) return;
    setIsScanning(true);
    setError(null);
    setScanBanner(null);

    try {
      const formData = new FormData();
      pages.forEach((p, idx) => {
        formData.append('pages', p.blob, `cv_page_${idx + 1}.jpg`);
      });

      const baseUrl = getBaseApiUrl();
      const res = await axios.post(
        `${baseUrl}/recruitment/cv/scan-camera`,
        formData,
        {
          headers: { Accept: 'application/json', 'Content-Type': undefined },
          timeout: 35000,
        },
      );

      const data = res.data;
      const pdfBytes = base64ToUint8Array(data.pdfBase64);
      const pdfBuffer = pdfBytes.buffer.slice(
        pdfBytes.byteOffset,
        pdfBytes.byteOffset + pdfBytes.byteLength,
      ) as ArrayBuffer;
      const pdfFile = new File([pdfBuffer], data.filename || 'cv_camera_scan.pdf', {
        type: 'application/pdf',
      });

      stopCamera();
      setScanBanner(
        `Đã đóng gói ${data.pageCount || pages.length} trang thành ${pdfFile.name} (${data.engine || 'Local Vision'}).`,
      );
      onScanComplete({
        file: pdfFile,
        extractedFields: data.extractedFields || {},
        engine: data.engine || 'ollama-vision',
        pageCount: data.pageCount || pages.length,
        warnings: data.warnings,
      });
    } catch {
      try {
        const fallbackPdf = await buildFallbackPdfFile(pages);
        stopCamera();
        setScanBanner(
          `Đã tạo tệp PDF cục bộ (${fallbackPdf.name}). Vui lòng kiểm tra thông tin liên hệ bên dưới trước khi gửi.`,
        );
        onScanComplete({
          file: fallbackPdf,
          extractedFields: {},
          engine: 'browser-canvas-pdf',
          pageCount: pages.length,
          warnings: [
            'Không kết nối được dịch vụ Local Vision trên server; tệp PDF đã được đóng gói trực tiếp trên trình duyệt.',
          ],
        });
      } catch {
        setError('Không thể đóng gói ảnh CV thành PDF. Vui lòng thử chụp lại.');
      }
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-indigo-600 p-1.5 text-white">
            <Camera className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-900">
              Quét CV bản giấy bằng Camera (0% API Key ngoài)
            </p>
            <p className="text-[11px] text-slate-600">
              Chụp 1–2 trang CV, tự tăng nét thành PDF và trích xuất thông tin bằng Local Vision.
            </p>
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={enhanceText}
            onChange={(e) => setEnhanceText(e.target.checked)}
            disabled={disabled || isScanning}
            className="rounded border-slate-300 text-indigo-600"
          />
          <span>Tăng nét văn bản</span>
        </label>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {scanBanner && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{scanBanner}</span>
        </div>
      )}

      {/* Camera Live Preview — Rectangular 4:3 Capture Frame */}
      {cameraActive && (
        <div className="relative mx-auto aspect-4/3 w-full max-w-xl overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-cover"
          />
          {/* Rectangular document frame guide */}
          <div className="pointer-events-none absolute inset-[7%] border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.42)]">
            <span className="absolute -top-0.5 -left-0.5 h-5 w-5 border-t-4 border-l-4 border-emerald-300" />
            <span className="absolute -top-0.5 -right-0.5 h-5 w-5 border-t-4 border-r-4 border-emerald-300" />
            <span className="absolute -bottom-0.5 -left-0.5 h-5 w-5 border-b-4 border-l-4 border-emerald-300" />
            <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 border-b-4 border-r-4 border-emerald-300" />
          </div>
          <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-slate-950/80 px-2.5 py-1 text-[11px] font-semibold text-white">
            Đặt trang CV vừa khung hình chữ nhật
          </div>
          <div className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-2">
            <button
              type="button"
              onClick={captureFromVideo}
              disabled={disabled || isScanning || pages.length >= 4}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Chụp trang {pages.length + 1}</span>
            </button>
            <button
              type="button"
              onClick={toggleFacingMode}
              title="Đổi camera trước/sau"
              className="rounded-lg bg-slate-800/85 p-2 text-white hover:bg-slate-700 cursor-pointer"
            >
              <SwitchCamera className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-lg bg-rose-600/90 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              Tắt
            </button>
          </div>
        </div>
      )}

      {/* Action Buttons Row */}
      <div className="flex flex-wrap items-center gap-2">
        {!cameraActive && (
          <>
            <button
              type="button"
              disabled={disabled || isScanning || pages.length >= 4}
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Mở Camera chụp CV</span>
            </button>

            {permissionState !== 'granted' && (
              <button
                type="button"
                disabled={disabled || isScanning || requestingPerm}
                onClick={() => void handleRequestPermission()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  {requestingPerm
                    ? 'Đang xin quyền...'
                    : permissionState === 'denied'
                      ? 'Cấp lại quyền Camera (Android/iOS)'
                      : 'Xin quyền Camera (Android/iOS)'}
                </span>
              </button>
            )}
          </>
        )}

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          <ImagePlus className="h-3.5 w-3.5 text-indigo-600" />
          <span>Chọn ảnh chụp CV</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            aria-label="Chọn ảnh chụp CV từ thiết bị"
            disabled={disabled || isScanning || pages.length >= 4}
            onChange={(e) => {
              void handleImageUpload(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
        </label>

        {pages.length > 0 && (
          <span className="text-[11px] font-semibold text-slate-600">
            Đã chụp {pages.length}/4 trang
          </span>
        )}
      </div>

      {/* Captured Pages Preview */}
      {pages.length > 0 && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {pages.map((page, index) => (
              <div
                key={page.id}
                className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white p-1"
              >
                <img
                  src={page.previewUrl}
                  alt={`Trang CV ${index + 1}`}
                  className="aspect-4/3 w-full rounded object-cover"
                />
                <span className="absolute left-2 top-2 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  Trang {index + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removePage(page.id)}
                  aria-label={`Xóa trang ${index + 1}`}
                  className="absolute right-2 top-2 rounded bg-rose-600 p-1 text-white opacity-90 hover:bg-rose-700 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={disabled || isScanning}
              onClick={() => void handlePackageAndScan()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {isScanning ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang đóng gói PDF & Quét thông tin...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Tạo PDF & Tự điền form ứng tuyển</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={disabled || isScanning}
              onClick={() => {
                pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
                setPages([]);
                setScanBanner(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Chụp lại</span>
            </button>
          </div>
        </div>
      )}

      {pages.length === 0 && !cameraActive && (
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          <span>
            Mẹo: Đặt tờ CV trên mặt phẳng đủ sáng, căn lề thẳng trong khung để Local Vision đọc chính xác Họ tên, Email và SĐT.
          </span>
        </div>
      )}
    </div>
  );
};

async function processUploadedImage(
  file: File,
  enhance: boolean,
): Promise<{ previewUrl: string; blob: Blob; width: number; height: number }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('File read failed'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => reject(new Error('Image decode timeout')), 500);
    image.onload = () => {
      clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Image decode failed'));
    };
    image.src = dataUrl;
  });

  const maxDim = 1800;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.drawImage(img, 0, 0, width, height);
  if (enhance) {
    enhanceDocumentCanvas(ctx, width, height);
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9),
  );
  if (!blob) throw new Error('Blob encode failed');

  return {
    previewUrl: URL.createObjectURL(blob),
    blob,
    width,
    height,
  };
}
