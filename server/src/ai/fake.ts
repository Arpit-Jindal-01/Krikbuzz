import type { LlmProvider, LlmRequest } from './client.js';

/** Scripted provider for tests: `reply` receives the request and returns the text (or throws). */
export function fakeProvider(reply: (req: LlmRequest) => string | Promise<string>, name = 'fake'): LlmProvider & { calls: LlmRequest[] } {
  const calls: LlmRequest[] = [];
  return {
    name,
    calls,
    async complete(req) {
      calls.push(req);
      return reply(req);
    },
  };
}
