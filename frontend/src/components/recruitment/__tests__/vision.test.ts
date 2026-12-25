import { describe, it, expect, vi } from 'vitest';
import {
  inspect,
  advance,
  outline,
  blockTelemetry,
} from '../vision';
const s = {
  count: 1,
  light: true,
  blink: 0.05,
  luma: 120,
  center: true,
};
describe('Vision', () => {
  it('requires open, closed, open', () => {
    expect([s, { ...s, blink: 0.7 }, s].reduce(advance, 0)).toBe(3);
    expect([s, s, s].reduce(advance, 0)).toBe(1);
  });
  it('resets on darkness or another person', () => {
    expect(advance(3, { ...s, count: 2 })).toBe(0);
    expect(advance(2, { ...s, light: false })).toBe(0);
  });
  it('frames a face from its landmarks', () => {
    const box = outline([
      { x: 0.25, y: 0.5 },
      { x: 0.75, y: 0.25 },
    ]);
    expect(box).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.25 });
  });
  it('refuses MediaPipe metrics and lets other requests through', async () => {
    const original = window.fetch;
    const spy = vi.fn().mockResolvedValue('ok');
    window.fetch = spy;
    try {
      blockTelemetry();
      await expect(
        window.fetch('https://odml.pa.googleapis.com/v1/log'),
      ).rejects.toThrow('disabled');
      expect(spy).not.toHaveBeenCalled();
      await expect(
        window.fetch('/interview/face_landmarker.task'),
      ).resolves.toBe('ok');
    } finally {
      window.fetch = original;
    }
  });
});
