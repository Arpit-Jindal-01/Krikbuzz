import type { FastifyInstance } from 'fastify';
import { HttpError, notFound } from '../errors.js';
import { playerProfile, searchPlayers } from '../services/playerStats.js';

export async function playerRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { q?: string } }>('/api/players/search', async (req) => {
    const q = (req.query.q ?? '').slice(0, 60);
    return { players: await searchPlayers(app.db, q) };
  });

  app.get<{ Params: { id: string } }>('/api/players/:id', async (req) => {
    if (!/^\d{1,9}$/.test(req.params.id)) throw new HttpError(400, 'bad_id', 'Invalid player id');
    const p = await playerProfile(app.db, Number(req.params.id));
    if (!p) throw notFound('Player not found', 'player_not_found');
    return p;
  });
}
