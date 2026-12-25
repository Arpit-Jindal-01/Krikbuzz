import { describe, expect, it } from 'vitest';
import { AiClient, RateLimited, TokenBucket, errorKind, extractJson } from './client.js';
import { fakeProvider } from './fake.js';
import { createAi, groqProvider } from './providers.js';
import { loadConfig } from '../config.js';

const clock = () => {
  let t = 0;
  return { now: () => t, advance: (ms: number) => (t += ms) };
};

describe('TokenBucket', () => {
  it('spends, refills and honours a reserve', () => {
    const c = clock();
    const b = new TokenBucket(4, 1, c.now);
    expect(b.take(1, 2)).toBe(true); // 4 -> 3
    expect(b.take(1, 2)).toBe(true); // 3 -> 2
    expect(b.take(1, 2)).toBe(false); // would leave 1 < reserve 2
    expect(b.take(1, 0)).toBe(true); // high priority may use the reserve
    c.advance(2000);
    expect(b.take(1, 2)).toBe(true);
  });
});

describe('AiClient', () => {
  const bucket = () => new TokenBucket(30, 0);
  it('is disabled with no providers and returns null', async () => {
    const ai = new AiClient([]);
    expect(ai.enabled).toBe(false);
    expect(await ai.text({ system: 's', user: 'u' })).toBeNull();
  });

  it('falls back to the next provider on error', async () => {
    const bad = fakeProvider(() => { throw new Error('boom'); }, 'bad');
    const good = fakeProvider(() => 'ok', 'good');
    const ai = new AiClient([{ provider: bad, bucket: bucket() }, { provider: good, bucket: bucket() }]);
    expect(await ai.text({ system: 's', user: 'u' })).toBe('ok');
    expect(ai.stats).toMatchObject({ failed: 1, ok: 1 });
  });

  it('times out slow providers', async () => {
    const slow: ReturnType<typeof fakeProvider> = {
      name: 'slow', calls: [],
      complete: (_r, signal) => new Promise((_res, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))),
    };
    const ai = new AiClient([{ provider: slow, bucket: bucket() }]);
    const t0 = Date.now();
    expect(await ai.text({ system: 's', user: 'u' }, { timeoutMs: 60 })).toBeNull();
    expect(Date.now() - t0).toBeLessThan(500);
  });

  it('keeps budget for high priority: low priority is skipped first', async () => {
    const p = fakeProvider(() => 'x');
    const ai = new AiClient([{ provider: p, bucket: new TokenBucket(10, 0) }], 0.5, 10); // reserve = 5
    let low = 0;
    for (let i = 0; i < 10; i++) if ((await ai.text({ system: '', user: '' }, { priority: 'low' })) != null) low++;
    expect(low).toBe(5);
    expect(await ai.text({ system: '', user: '' }, { priority: 'high' })).toBe('x');
    expect(ai.stats.skippedBudget).toBe(5);
  });

  it('json() parses fenced/embedded JSON and rejects invalid shapes', async () => {
    const p = fakeProvider(() => 'Sure!\n```json\n{"a":1}\n```');
    const ai = new AiClient([{ provider: p, bucket: bucket() }]);
    expect(await ai.json({ system: '', user: '' }, (v) => ((v as { a?: number }).a === 1 ? { a: 1 } : null))).toEqual({ a: 1 });
    expect(await ai.json({ system: '', user: '' }, () => null)).toBeNull();
    expect(extractJson('xx {"k":2} yy')).toBe('{"k":2}');
  });

  it('status reports the error kind without leaking the provider message', async () => {
    expect(errorKind('groq 429 {"error":"Rate limit reached for org_secret on tokens per day (TPD)"}')).toBe('http 429 (tokens per day)');
    const ai = new AiClient([{ provider: fakeProvider(() => { throw new Error('groq 401 key gsk_secret'); }), bucket: bucket() }]);
    expect(await ai.text({ system: '', user: '' })).toBeNull();
    expect(JSON.stringify(ai.status())).not.toContain('secret');
    expect(ai.status()).toMatchObject({ failed: 1, lastError: { kind: 'http 401' } });
  });

  it('keeps half of the day for Ask and moderation, and caps each background job', async () => {
    const p = fakeProvider(() => 'x');
    const ai = new AiClient([{ provider: p, bucket: new TokenBucket(500, 0) }]);
    let n = 0;
    for (let i = 0; i < 20; i++) if (await ai.text({ system: '', user: '' }, { priority: 'low', budget: 'summary' })) n++;
    expect(n).toBe(10);
    p.quota = { limit: 100, remaining: 50 };
    expect(await ai.text({ system: '', user: '' }, { priority: 'low', budget: 'lines' })).toBeNull();
    expect(await ai.text({ system: '', user: '' }, { priority: 'high' })).toBe('x');
  });

  it('after a 429 it leaves that provider alone until the wait is over and uses the backup', async () => {
    const c = clock();
    let limited = true;
    const a = fakeProvider(() => { if (limited) throw new RateLimited('groq 429', 60_000); return 'a'; }, 'a');
    const b = fakeProvider(() => 'b', 'b');
    const ai = new AiClient([{ provider: a, bucket: bucket() }, { provider: b, bucket: bucket() }], 0.4, 30, c.now);
    expect(await ai.text({ system: '', user: '' })).toBe('b');
    expect(await ai.text({ system: '', user: '' })).toBe('b');
    expect(a.calls.length).toBe(1);
    limited = false;
    c.advance(61_000);
    expect(await ai.text({ system: '', user: '' })).toBe('a');
  });

  it('groq: reads the requests left today and the wait from the response headers', async () => {
    const reply = (status: number, headers: Record<string, string>) => (async () => new Response(JSON.stringify({ choices: [{ message: { content: 'hi' } }] }), { status, headers })) as unknown as typeof fetch;
    const ok = groqProvider('k', 'openai/gpt-oss-20b', reply(200, { 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '71' }));
    await ok.complete({ system: '', user: '' }, new AbortController().signal);
    expect(ok.quota).toEqual({ limit: 100, remaining: 71 });
    const no = groqProvider('k', 'openai/gpt-oss-20b', reply(429, { 'retry-after': '120' }));
    await expect(no.complete({ system: '', user: '' }, new AbortController().signal)).rejects.toMatchObject({ retryMs: 120_000 });
  });

  it('createAi: none => disabled; keys decide the chain', () => {
    expect(createAi(loadConfig({ JWT_SECRET: 's' })).enabled).toBe(false);
    expect(createAi(loadConfig({ JWT_SECRET: 's', AI_PROVIDER: 'groq' })).enabled).toBe(false); // no key
    const both = createAi(loadConfig({ JWT_SECRET: 's', AI_PROVIDER: 'groq', GROQ_API_KEY: 'k', GEMINI_API_KEY: 'g' }));
    expect(both.providers).toEqual(['groq gpt-oss-20b', 'groq gpt-oss-120b', 'gemini']);
    expect(createAi(loadConfig({ JWT_SECRET: 's', AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'g' })).providers).toEqual(['gemini']);
  });
});
