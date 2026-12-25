import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  getCameraErrorMessage,
  requestCameraPermission,
  requestCameraStream,
} from '../camera-permission';

describe('camera-permission helper (Android / iOS / Desktop)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns clear platform-specific guidance when permission is denied on iOS and Android', () => {
    const err = Object.assign(new Error('Permission denied'), {
      name: 'NotAllowedError',
    });

    expect(getCameraErrorMessage(err, 'ios')).toContain('iOS');
    expect(getCameraErrorMessage(err, 'ios')).toContain('Safari');
    expect(getCameraErrorMessage(err, 'android')).toContain('Android');
    expect(getCameraErrorMessage(err, 'android')).toContain('Quyền');
  });

  it('falls back to simpler video constraints when OverconstrainedError happens on mobile', async () => {
    const fakeTrack = { stop: vi.fn() };
    const fakeStream = { getTracks: () => [fakeTrack] } as unknown as MediaStream;
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('Overconstrained'), {
          name: 'OverconstrainedError',
        }),
      )
      .mockResolvedValueOnce(fakeStream);

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const stream = await requestCameraStream({ facingMode: 'environment' });
    expect(stream).toBe(fakeStream);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
  });

  it('requests camera permission and stops the probe stream immediately', async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop }],
    });

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const result = await requestCameraPermission('environment');
    expect(result.granted).toBe(true);
    expect(result.state).toBe('granted');
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
