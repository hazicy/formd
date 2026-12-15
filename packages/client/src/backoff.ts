export interface BackoffOptions {
  initialMs?: number;
  maxMs?: number;
  factor?: number;
  /** Jitter ratio in [0, 1]. Default 0.2 (±20% randomization). */
  jitter?: number;
}

export interface Backoff {
  /** Returns the next delay in milliseconds and advances the backoff state. */
  next(): number;
  /** Resets the backoff back to initialMs. */
  reset(): void;
}

export function createBackoff(options: BackoffOptions = {}): Backoff {
  const initialMs = options.initialMs ?? 1_000;
  const maxMs = options.maxMs ?? 30_000;
  const factor = options.factor ?? 2;
  const jitter = options.jitter ?? 0.2;
  let current = initialMs;

  return {
    next() {
      const base = current;
      current = Math.min(current * factor, maxMs);

      if (jitter <= 0) return base;
      const spread = base * jitter;
      const randomized = base + (Math.random() * 2 - 1) * spread;

      return Math.max(0, Math.round(randomized));
    },
    reset() {
      current = initialMs;
    },
  };
}
