import type { Config } from '../config.js';
import { AiClient, TokenBucket, type LlmProvider, type LlmRequest, type Slot } from './client.js';

type Fetch = typeof fetch;

export function groqProvider(apiKey: string, model: string, f: Fetch = fetch): LlmProvider {
  const reasoning = /gpt-oss|qwen3|deepseek-r1/.test(model);
  return {
    name: 'groq',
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
      if (!res.ok) throw new Error(`groq ${res.status} ${(await res.text().catch(() => '')).slice(0, 400)}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const out = data.choices?.[0]?.message?.content;
      if (!out) throw new Error('groq empty');
      return out;
    },
  };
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
      if (!res.ok) throw new Error(`gemini ${res.status} ${(await res.text().catch(() => '')).slice(0, 400)}`);
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
      if (!out) throw new Error('gemini empty');
      return out;
    },
  };
}

/**
 * AI_PROVIDER picks the primary; the other one is used as a fallback only if its key is also set.
 * Free-tier friendly budgets: groq ~30 req/min, gemini ~10 req/min.
 */
export function createAi(config: Config, f: Fetch = fetch): AiClient {
  const slots: Slot[] = [];
  const groq = (): Slot | null =>
    config.groqApiKey
      ? { provider: groqProvider(config.groqApiKey, config.groqModel, f), bucket: new TokenBucket(30, 0.5) }
      : null;
  const gemini = (): Slot | null =>
    config.geminiApiKey
      ? { provider: geminiProvider(config.geminiApiKey, config.geminiModel, f), bucket: new TokenBucket(10, 10 / 60) }
      : null;
  const order = config.aiProvider === 'gemini' ? [gemini, groq] : config.aiProvider === 'groq' ? [groq, gemini] : [];
  for (const make of order) {
    const s = make();
    if (s) slots.push(s);
  }
  return new AiClient(slots);
}
