export type MobilePlatform = 'ios' | 'android' | 'desktop';
export type CameraPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export function detectMobilePlatform(): MobilePlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const isIpadOsDesktopUa =
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  if (/iPad|iPhone|iPod/i.test(ua) || isIpadOsDesktopUa) {
    return 'ios';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

export function isCameraSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

/**
 * Query browser camera permission state safely across Android Chrome, iOS Safari, and Desktop.
 * Note: iOS Safari does not support `camera` in navigator.permissions.query and throws TypeError;
 * in that case we cleanly fall back to `'prompt'` so the user can tap to trigger the native iOS sheet.
 */
export async function getCameraPermissionState(): Promise<CameraPermissionState> {
  if (!isCameraSupported()) return 'unsupported';
  try {
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: 'camera' as PermissionName,
      });
      if (
        status.state === 'granted' ||
        status.state === 'denied' ||
        status.state === 'prompt'
      ) {
        return status.state;
      }
    }
  } catch {
    // Expected on iOS Safari / Firefox when 'camera' permission query is unsupported
  }
  return 'prompt';
}

/**
 * Returns clear Vietnamese guidance tailored for iOS, Android, and Desktop when camera access fails.
 */
export function getCameraErrorMessage(
  err: unknown,
  platform: MobilePlatform = detectMobilePlatform(),
): string {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return 'Trình duyệt Android/iOS chỉ cho phép mở camera qua kết nối bảo mật HTTPS (hoặc localhost). Vui lòng truy cập bằng đường dẫn https://.';
  }

  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError'
  ) {
    if (platform === 'ios') {
      return 'Chưa được cấp quyền camera trên iOS. Hãy vào Cài đặt → Safari (hoặc Chrome) → Camera → Cho phép, hoặc nhấn biểu tượng "aA" / ổ khóa trên thanh địa chỉ → Cài đặt trang web → Camera → Cho phép, rồi thử lại.';
    }
    if (platform === 'android') {
      return 'Chưa được cấp quyền camera trên Android. Hãy nhấn biểu tượng ổ khóa / cài đặt cạnh thanh địa chỉ → Quyền → Camera → Cho phép, rồi bấm thử lại.';
    }
    return 'Trình duyệt đang chặn quyền truy cập camera. Hãy nhấn biểu tượng ổ khóa trên thanh địa chỉ → Cho phép camera rồi thử lại.';
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Không tìm thấy thiết bị camera khả dụng. Bạn vẫn có thể chọn ảnh chụp trực tiếp từ thư viện thiết bị.';
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera đang được ứng dụng khác sử dụng. Hãy đóng ứng dụng đó rồi bấm mở camera lại.';
  }

  if (platform === 'ios' || platform === 'android') {
    return 'Không thể mở camera trực tiếp trên thiết bị di động. Hãy bấm "Xin quyền Camera" hoặc chọn ảnh chụp từ máy.';
  }

  return 'Không thể mở camera (chưa cấp quyền hoặc thiết bị không có webcam). Hãy chọn ảnh chụp từ máy.';
}

/**
 * Requests a live camera MediaStream with progressive constraint fallbacks
 * for reliable compatibility across iOS Safari, Android Chrome, and Desktop webcams.
 */
export async function requestCameraStream(options: {
  facingMode?: 'environment' | 'user';
  width?: number;
  height?: number;
} = {}): Promise<MediaStream> {
  const { facingMode = 'environment', width = 1600, height = 1200 } = options;

  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    const secErr = new Error('Secure context required for camera');
    secErr.name = 'SecurityError';
    throw secErr;
  }

  if (!isCameraSupported()) {
    const supErr = new Error('Camera API unsupported');
    supErr.name = 'NotSupportedError';
    throw supErr;
  }

  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: width },
        height: { ideal: height },
      },
      audio: false,
    },
    {
      video: { facingMode },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];

  let lastError: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const errName =
        typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name?: unknown }).name || '')
          : '';
      // Stop immediately on explicit user denial or hardware busy
      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError' ||
        errName === 'NotReadableError'
      ) {
        throw err;
      }
    }
  }

  throw lastError;
}

/**
 * Explicitly triggers the native Android / iOS camera permission dialog from a user click/tap,
 * then releases the temporary camera track cleanly.
 */
export async function requestCameraPermission(
  facingMode: 'environment' | 'user' = 'environment',
): Promise<{
  granted: boolean;
  state: CameraPermissionState;
  message: string;
}> {
  const platform = detectMobilePlatform();
  try {
    const stream = await requestCameraStream({
      facingMode,
      width: 1280,
      height: 960,
    });
    stream.getTracks().forEach((track) => track.stop());
    return {
      granted: true,
      state: 'granted',
      message:
        platform === 'ios'
          ? 'Đã cấp quyền Camera trên iOS thành công.'
          : platform === 'android'
            ? 'Đã cấp quyền Camera trên Android thành công.'
            : 'Đã cấp quyền truy cập Camera thành công.',
    };
  } catch (err) {
    const state = await getCameraPermissionState();
    return {
      granted: false,
      state: state === 'granted' ? 'denied' : state,
      message: getCameraErrorMessage(err, platform),
    };
  }
}

/**
 * Captures a crisp rectangular JPEG frame from a live video element, center-cropping
 * to the exact target rectangular aspect ratio (e.g. 4/3) to match an `object-cover` viewfinder.
 */
export async function captureRectangularFrame(
  video: HTMLVideoElement,
  options: {
    aspectRatio?: number;
    maxWidth?: number;
    quality?: number;
    mirror?: boolean;
    postProcess?: (
      ctx: CanvasRenderingContext2D,
      width: number,
      height: number,
    ) => void;
  } = {},
): Promise<{ blob: Blob; width: number; height: number } | null> {
  const {
    aspectRatio = 4 / 3,
    maxWidth = 1600,
    quality = 0.9,
    mirror = false,
    postProcess,
  } = options;

  const srcW = video.videoWidth || 1280;
  const srcH = video.videoHeight || 960;
  if (!srcW || !srcH) return null;

  const srcAspect = srcW / srcH;
  let cropX = 0;
  let cropY = 0;
  let cropW = srcW;
  let cropH = srcH;

  if (srcAspect > aspectRatio) {
    cropW = Math.round(srcH * aspectRatio);
    cropX = Math.round((srcW - cropW) / 2);
  } else if (srcAspect < aspectRatio) {
    cropH = Math.round(srcW / aspectRatio);
    cropY = Math.round((srcH - cropH) / 2);
  }

  const outW = Math.min(cropW, maxWidth);
  const outH = Math.max(1, Math.round(outW / aspectRatio));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (mirror) {
    ctx.save();
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
    ctx.restore();
  } else {
    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
  }

  if (postProcess) {
    postProcess(ctx, outW, outH);
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality),
  );
  if (!blob) return null;

  return { blob, width: outW, height: outH };
}
