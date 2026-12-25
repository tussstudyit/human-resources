export type Point = { x: number; y: number };
export function inspect(faces: Point[][], luma: number, blink: number) {
  const count = faces.length,
    light = luma >= 55 && luma <= 225;
  const f = faces[0];
  const empty = {
    count,
    light,
    luma,
    blink,
    center: false,
  };
  if (count !== 1 || !f?.[477]) return empty;
  const x = (f[234].x + f[454].x) / 2,
    y = (f[10].y + f[152].y) / 2;
  const width = Math.abs(f[454].x - f[234].x);
  const center =
    Math.abs(x - 0.5) < 0.2 &&
    Math.abs(y - 0.5) < 0.23 &&
    width > 0.13 &&
    f[10].y > 0.01 &&
    f[152].y < 0.99;
  return { count, light, luma, blink, center };
}
// Bounding box of one face, in 0-1 video coordinates.
export function outline(face: Point[]) {
  const xs = face.map((p) => p.x),
    ys = face.map((p) => p.y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
export type Box = ReturnType<typeof outline>;
// MediaPipe posts usage metrics to Google and offers no switch to turn it off.
// Face analysis must stay on this device, so that one host is refused.
const TELEMETRY = 'https://odml.pa.googleapis.com/';
let guarded = false;
export function blockTelemetry() {
  if (guarded) return;
  guarded = true;
  const original = window.fetch;
  window.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    return url.startsWith(TELEMETRY)
      ? Promise.reject(new TypeError('MediaPipe telemetry is disabled'))
      : original.call(window, input, init);
  };
}
export type Sample = ReturnType<typeof inspect>;
export function advance(stage: number, s: Sample) {
  if (!s.light || !s.center || s.count !== 1) return 0;
  if (stage === 0 && s.blink < 0.3) return 1;
  if (stage === 1 && s.blink > 0.5) return 2;
  if (stage === 2 && s.blink < 0.3) return 3;
  return stage;
}
