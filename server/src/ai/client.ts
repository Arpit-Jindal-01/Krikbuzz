/**
 * Provider-agnostic LLM access. Every caller treats `null` as "no AI available right now" and has a
 * deterministic fallback, so the product works identically with AI_PROVIDER=none.
 */
export type Priority = 'high' | 'low';
/** Background jobs with their own daily cap, so none of them can starve Ask and moderation. */
export type Budget = 'lines' | 'wickets' | 'summary';
const DAILY_CAP: Record<Budget, number> = { lines: 30, wickets: 10, summary: 10 };
/** Share of the provider's daily requests that only Ask and moderation may use. */
const DAILY_RESERVE = 0.5;

/** The provider said to stop (HTTP 429). */
export class RateLimited extends Error {
  constructor(message: string, readonly retryMs: number) {
    super(message);
  }
}

export interface LlmRequest {
  system: string;
  user: string;
  /** Ask the model for a JSON object. */
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
}

export interface LlmProvider {
  readonly name: string;
  /** Requests left today as last reported by the provider. */
  quota?: { limit: number; remaining: number } | null;
  /** Throws on HTTP/network errors. Must honour `signal`. */
  complete(req: LlmRequest, signal: AbortSignal): Promise<string>;
}

/** Simple token bucket. `reserve` keeps capacity free for higher-priority callers. */
export class TokenBucket {
  private tokens: number;
  private last: number;
  constructor(
    private readonly capacity: number,
    private readonly refillPerSec: number,
    private readonly now: () => number = Date.now,
  ) {
    this.tokens = capacity;
    this.last = now();
  }
  take(n = 1, reserve = 0): boolean {
    const t = this.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) / 1000) * this.refillPerSec);
    this.last = t;
    if (this.tokens - n < reserve) return false;
    this.tokens -= n;
    return true;
  }
}

export interface AiStats { calls: number; ok: number; failed: number; skippedBudget: number; invalid: number }

export interface Slot { provider: LlmProvider; bucket: TokenBucket }

export class AiClient {
  readonly stats: AiStats = { calls: 0, ok: 0, failed: 0, skippedBudget: 0, invalid: 0 };

  /**
   * @param slots tried in order (primary, then fallback)
   * @param lowPriorityReserve fraction of each bucket that only `high` calls may use
   */
  constructor(
    private readonly slots: Slot[],
    private readonly lowPriorityReserve = 0.4,
    private readonly capacityHint = 30,
    private readonly now: () => number = Date.now,
  ) {}

  private pausedUntil = new Map<LlmProvider, number>();
  private day = '';
  private used: Partial<Record<Budget, number>> = {};

  /** Counts one background request against its daily cap. False when today's share is spent. */
  private spend(b: Budget): boolean {
    const today = new Date(this.now()).toISOString().slice(0, 10);
    if (today !== this.day) { this.day = today; this.used = {}; }
    if ((this.used[b] ?? 0) >= DAILY_CAP[b]) return false;
    this.used[b] = (this.used[b] ?? 0) + 1;
    return true;
  }

  /** Can this provider be asked now, given its cooldown and what is left of its day? */
  private available(p: LlmProvider, priority: Priority): boolean {
    if ((this.pausedUntil.get(p) ?? 0) > this.now()) return false;
    return priority === 'high' || !p.quota || p.quota.remaining > p.quota.limit * DAILY_RESERVE;
  }

  /** Error kind only (HTTP status, quota window or timeout), never the provider's message: safe to show publicly. */
  lastError: { provider: string; kind: string; at: string } | null = null;
  lastOkAt: string | null = null;

  status() {
    return { enabled: this.enabled, providers: this.providers, ...this.stats, today: this.slots.map(({ provider: p }) => ({ provider: p.name, quota: p.quota ?? null, pausedUntil: (this.pausedUntil.get(p) ?? 0) > this.now() ? new Date(this.pausedUntil.get(p)!).toISOString() : null })), lastOkAt: this.lastOkAt, lastError: this.lastError };
  }

  private lastWarn = new Map<string, number>();

  get enabled(): boolean {
    return this.slots.length > 0;
  }
  get providers(): string[] {
    return this.slots.map((s) => s.provider.name);
  }

  async text(req: LlmRequest, opts: { priority?: Priority; timeoutMs?: number; budget?: Budget } = {}): Promise<string | null> {
    const priority = opts.priority ?? 'high';
    const timeoutMs = opts.timeoutMs ?? 2000;
    if (opts.budget && (!this.slots.some((s) => this.available(s.provider, priority)) || !this.spend(opts.budget))) {
      this.stats.skippedBudget++;
      return null;
    }
    for (const { provider, bucket } of this.slots) {
      if (!this.available(provider, priority)) {
        this.stats.skippedBudget++;
        continue;
      }
      const reserve = priority === 'low' ? this.capacityHint * this.lowPriorityReserve : 0;
      if (!bucket.take(1, reserve)) {
        this.stats.skippedBudget++;
        continue;
      }
      this.stats.calls++;
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), timeoutMs);
      try {
        const out = await provider.complete(req, ac.signal);
        this.stats.ok++;
        this.lastOkAt = new Date().toISOString();
        return out;
      } catch (e) {
        this.stats.failed++;
        // Asking again before the provider allows it only wastes the user's time.
        if (e instanceof RateLimited) this.pausedUntil.set(provider, this.now() + e.retryMs);
        this.lastError = { provider: provider.name, kind: ac.signal.aborted ? 'timeout' : errorKind((e as Error).message), at: new Date().toISOString() };
        // Visible in the deploy log (at most once a minute per provider): a silent fallback hides a dead key or a retired model.
        const t = Date.now();
        if (t - (this.lastWarn.get(provider.name) ?? 0) > 60_000) {
          this.lastWarn.set(provider.name, t);
          console.warn(`[ai] ${provider.name} request failed: ${(e as Error).message}`);
        }
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  /** JSON helper: parses the reply and runs `validate`; anything unusable is `null`. */
  async json<T>(
    req: LlmRequest,
    validate: (v: unknown) => T | null,
    opts: { priority?: Priority; timeoutMs?: number; budget?: Budget } = {},
  ): Promise<T | null> {
    const raw = await this.text({ ...req, json: true }, opts);
    if (raw == null) return null;
    try {
      const v = validate(JSON.parse(extractJson(raw)));
      if (v == null) this.stats.invalid++;
      return v;
    } catch {
      this.stats.invalid++;
      return null;
    }
  }
}

/** Models sometimes wrap JSON in prose or code fences. */
export function extractJson(s: string): string {
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) return fence[1].trim();
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  return a >= 0 && b > a ? s.slice(a, b + 1) : s;
}

export function errorKind(message: string): string {
  const code = message.match(/^\w+ (\d{3})\b/)?.[1];
  const window = message.match(/(tokens|requests) per (day|minute)/i)?.[0].toLowerCase();
  return code ? `http ${code}${window ? ` (${window})` : ''}` : 'network or empty reply';
}
