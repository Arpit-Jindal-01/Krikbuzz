/** Sliding-window rate limiter keyed by string (user id). In-memory: per instance (see ARCHITECTURE for the Redis path). */
export class SlidingWindow {
  private hits = new Map<string, number[]>();
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records a hit and returns 0 if allowed, otherwise ms until the next slot frees. */
  hit(key: string): number {
    const t = this.now();
    const list = (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs);
    if (list.length >= this.limit) {
      this.hits.set(key, list);
      return this.windowMs - (t - list[0]);
    }
    list.push(t);
    this.hits.set(key, list);
    return 0;
  }

  /** Drop idle keys so the map cannot grow without bound. */
  sweep(): void {
    const t = this.now();
    for (const [k, v] of this.hits) if (v.every((x) => t - x >= this.windowMs)) this.hits.delete(k);
  }
}
