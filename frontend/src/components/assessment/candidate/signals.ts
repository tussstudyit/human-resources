import type { SignType } from '@/types/assessment';

export type Sign = {
  id: string;
  type: SignType;
  ago: number;
  duration?: number;
};
type Open = { id?: string; since: number; clear?: number };
type Queued = { id: string; type: SignType; at: number; duration?: number };

// How long a state must last before it counts, so a blink of the camera or a
// quick click on the browser's own frame is not a sign.
const patience: Partial<Record<SignType, number>> = {
  TAB_HIDDEN: 0,
  FOCUS_LOST: 700,
  FULLSCREEN_EXIT: 0,
  SECOND_SCREEN: 0,
  FACE_ABSENT: 4000,
  MULTIPLE_FACES: 3000,
  CAMERA_OFF: 1000,
  CAMERA_COVERED: 3000,
};
/** Face signs flicker, so they end only after the picture is good again for this long. */
const SETTLE = 1500;
const settles: SignType[] = ['FACE_ABSENT', 'MULTIPLE_FACES', 'CAMERA_COVERED'];

/**
 * Collects signs until the server has confirmed them. Times are milliseconds of
 * performance.now(), so the computer's clock does not matter.
 */
export class SignalLog {
  private open = new Map<SignType, Open>();
  private queue = new Map<string, Queued>();

  /** Tells whether a state is on or off. True when it has just become a sign. */
  set(type: SignType, on: boolean, now: number): boolean {
    const state = this.open.get(type);
    if (on) {
      if (!state) this.open.set(type, { since: now });
      const current = this.open.get(type)!;
      current.clear = undefined;
      if (current.id || now - current.since < (patience[type] ?? 0))
        return false;
      current.id = crypto.randomUUID();
      this.queue.set(current.id, { id: current.id, type, at: current.since });
      return true;
    }
    if (!state) return false;
    if (settles.includes(type)) {
      state.clear ??= now;
      if (now - state.clear < SETTLE) return false;
    }
    this.open.delete(type);
    if (state.id)
      this.queue.set(state.id, {
        id: state.id,
        type,
        at: state.since,
        duration: Math.round((state.clear ?? now) - state.since),
      });
    return false;
  }
  /** Something that happened at once, such as a copy. */
  pulse(type: SignType, now: number) {
    const id = crypto.randomUUID();
    this.queue.set(id, { id, type, at: now });
  }
  isOpen(type: SignType) {
    return !!this.open.get(type)?.id;
  }
  /** What to send now. Nothing leaves the queue before confirm(). */
  batch(now: number): { signs: Sign[]; confirm: () => void } {
    const taken = [...this.queue.values()].slice(0, 50);
    return {
      signs: taken.map(({ id, type, at, duration }) => ({
        id,
        type,
        ago: Math.max(0, Math.round(now - at)),
        ...(duration !== undefined && { duration }),
      })),
      confirm: () => {
        // Keep one that ended while its beginning was on the way.
        for (const sign of taken)
          if (this.queue.get(sign.id) === sign) this.queue.delete(sign.id);
      },
    };
  }
  get size() {
    return this.queue.size;
  }
}
