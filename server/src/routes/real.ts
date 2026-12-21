import type { FastifyInstance } from 'fastify';

export async function realRoutes(app: FastifyInstance) {
  // Public and read-only: guests can see real scores too.
  app.get('/api/real-matches', async () => {
    if (!app.realMatches.enabled) return { enabled: false, matches: [], updatedAt: null };
    const snap = await app.realMatches.get();
    return { enabled: true, matches: snap?.matches ?? [], updatedAt: snap?.fetchedAt ?? null };
  });
}
