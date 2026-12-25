import type { Config } from '../config.js';
import { AiClient, RateLimited, TokenBucket, type LlmProvider, type LlmRequest, type Slot } from './client.js';

type Fetch = typeof fetch;

/** 429 with the provider's own waiting time (between 5 s and 1 h: a daily limit frees up gradually). */
function httpError(name: string, res: Response, body: string): Error {
  const msg = `${name} ${res.status} ${body.slice(0, 400)}`;
  if (res.status !== 429) return new Error(msg);
  const s = Number(res.headers.get('retry-after'));
  return new RateLimited(msg, Math.min(3_600_000, Math.max(5000, (Number.isFinite(s) && s > 0 ? s : 60) * 1000)));
}

export function groqProvider(apiKey: string, model: string, f: Fetch = fetch): LlmProvider {
  const reasoning = /gpt-oss|qwen3|deepseek-r1/.test(model);
  const self: LlmProvider = {
    name: `groq ${model.split('/').pop()}`,
    quota: null,
    async complete(req: LlmRequest, signal: AbortSignal) {
      const res = await f('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          temperature: req.temperature ?? 0.4,
          // gpt-oss models "think" first and those tokens count against the limit: keep thinking short and leave room for the answer.
          ...(reasoning
            ? { max_completion_tokens: (req.maxTokens ?? 300) + 400, reasoning_effort: 'low' }
            : { max_tokens: req.maxTokens ?? 300 }),
          ...(req.json ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            { role: 'system', content: req.system },
            { role: 'user', content: req.user },
          ],
        }),
      });
      // Groq reports the requests left TODAY on every reply, so the budget survives a restart.
      const limit = Number(res.headers?.get('x-ratelimit-limit-requests') ?? NaN);
      const remaining = Number(res.headers?.get('x-ratelimit-remaining-requests') ?? NaN);
      if (limit > 0 && remaining >= 0) self.quota = { limit, remaining };
      if (!res.ok) throw httpError('groq', res, await res.text().catch(() => ''));
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const out = data.choices?.[0]?.message?.content;
      if (!out) throw new Error('groq empty');
      return out;
    },
  };
  return self;
}

export function geminiProvider(apiKey: string, model: string, f: Fetch = fetch): LlmProvider {
  return {
    name: 'gemini',
    async complete(req: LlmRequest, signal: AbortSignal) {
      const res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: 'user', parts: [{ text: req.user }] }],
          generationConfig: {
            temperature: req.temperature ?? 0.4,
            maxOutputTokens: req.maxTokens ?? 300,
            ...(req.json ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });
      if (!res.ok) throw httpError('gemini', res, await res.text().catch(() => ''));
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
      if (!out) throw new Error('gemini empty');
      return out;
    },
  };
}

/**
 * AI_PROVIDER picks the primary; the other one is used as a fallback only if its key is also set.
 * Groq limits each model separately, so a second Groq model backs up the first.
 * Free-tier friendly budgets: ~10 requests a minute each.
 */
export function createAi(config: Config, f: Fetch = fetch): AiClient {
  const perMinute = () => new TokenBucket(10, 10 / 60);
  const groq = (): Slot[] =>
    config.groqApiKey
      ? [...new Set([config.groqModel, config.groqBackupModel])].map((m) => ({ provider: groqProvider(config.groqApiKey!, m, f), bucket: perMinute() }))
      : [];
  const gemini = (): Slot[] =>
    config.geminiApiKey ? [{ provider: geminiProvider(config.geminiApiKey, config.geminiModel, f), bucket: perMinute() }] : [];
  const order = config.aiProvider === 'gemini' ? [gemini, groq] : config.aiProvider === 'groq' ? [groq, gemini] : [];
  return new AiClient(order.flatMap((make) => make()), 0.4, 10);
}
