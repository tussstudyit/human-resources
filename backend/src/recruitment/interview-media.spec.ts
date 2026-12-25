import { describe, it, expect, vi } from 'vitest';
import {
  parseMetrics,
  folder,
  prepareClip,
} from './interview-media.js';
import { TrackingGuard } from './tracking.guard.js';
import { signAction } from './action-links.js';
import type { ExecutionContext } from '@nestjs/common';
const data = {
  consent: true,
  lightingOk: true,
  blink: true,
  samples: 90,
  forward: 60,
  stable: 45,
  absent: 1,
  multiple: 2,
};
describe('Interview', () => {
  it('keeps only allowed summary fields', () => {
    expect(
      parseMetrics(JSON.stringify({ ...data, path: 'x' })),
    ).not.toHaveProperty('path');
  });
  it.each([
    { consent: false },
    { lightingOk: false },
    { blink: false },
    { samples: 0 },
    { forward: 89 },
    { absent: -1 },
    { stable: 4.5 },
    { multiple: '1' },
  ])('rejects %j', (bad) =>
    expect(() => parseMetrics(JSON.stringify({ ...data, ...bad }))).toThrow(),
  );
  it('rejects path fragments', () =>
    expect(() => folder('../private')).toThrow());
  it('rejects non-video', async () => {
    await expect(
      prepareClip(Buffer.alloc(100), JSON.stringify(data)),
    ).rejects.toThrow();
  });
  it('requires a tracking link for this candidate', () => {
    vi.stubEnv('JWT_SECRET', crypto.randomUUID());
    try {
      const guard = new TrackingGuard();
      const ctx = (token: string) =>
        ({
          switchToHttp: () => ({
            getRequest: () => ({
              headers: { 'x-tracking-token': token },
              params: { id: 'alice' },
            }),
          }),
        }) as ExecutionContext;
      expect(guard.canActivate(ctx(signAction('alice', 'e', 'track')))).toBe(
        true,
      );
      expect(() =>
        guard.canActivate(ctx(signAction('bob', 'e', 'track'))),
      ).toThrow();
      expect(() =>
        guard.canActivate(ctx(signAction('alice', 'e', 'rsvp'))),
      ).toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
