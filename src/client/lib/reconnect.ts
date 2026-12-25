/** Compute exponential backoff delay (1s base, 30s ceiling) with ±30% jitter. */
export function computeReconnectDelayMs(attempt: number, random: () => number = Math.random): number {
  const safeAttempt = Math.max(0, Math.min(10, Math.floor(attempt)));
  const exp = Math.min(30_000, 1000 * 2 ** safeAttempt);
  const jitterFactor = 0.7 + random() * 0.6;
  return Math.max(500, Math.min(30_000, Math.round(exp * jitterFactor)));
}
