import type { ExecutionContext } from '@nestjs/common';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signAction } from './action-links.js';
import { TrackingGuard } from './tracking.guard.js';

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', crypto.randomUUID());
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it('requires a tracking link for this candidate', () => {
  const allowed = (token: string) =>
    new TrackingGuard().canActivate({
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { 'x-tracking-token': token },
          params: { id: 'alice' },
        }),
      }),
    } as ExecutionContext);
  expect(allowed(signAction('alice', 'e', 'track'))).toBe(true);
  expect(() => allowed(signAction('bob', 'e', 'track'))).toThrow();
  expect(() => allowed(signAction('alice', 'e', 'rsvp'))).toThrow();
});
