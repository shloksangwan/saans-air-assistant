/**
 * In-memory protections for the model proxy. On serverless platforms each warm
 * instance keeps its own copy, which is enough to stop casual abuse of the API key;
 * a shared store (e.g. Redis) would be the next step at scale.
 */

/** Fixed-size sliding window per client: at most `limit` requests per `windowMs`. */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxClients = 5_000,
  ) {}

  /** Records a request and returns how many ms to wait, or 0 if it is allowed. */
  check(clientId: string, now: number): number {
    const recent = (this.hits.get(clientId) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(clientId, recent);
      const oldest = recent[0] ?? now;
      return this.windowMs - (now - oldest);
    }
    recent.push(now);
    this.hits.delete(clientId);
    this.hits.set(clientId, recent);
    if (this.hits.size > this.maxClients) {
      const oldest = this.hits.keys().next().value;
      if (oldest !== undefined) this.hits.delete(oldest);
    }
    return 0;
  }
}

/** Least-recently-used cache with expiry, so repeat requests do not spend model quota. */
export class TtlCache<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 200,
  ) {}

  get(key: string, now: number): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    if (entry.expiresAt <= now) return undefined;
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, now: number): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: now + this.ttlMs });
    if (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
  }
}
