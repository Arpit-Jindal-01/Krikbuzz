import { api } from './api';
import { useNav, useToasts } from '../store/ui';

/** Open a player's profile from a name shown on a scorecard or table (resolved to the stable player id first). */
export async function openPlayerByName(name: string) {
  const clean = name.replace(/\(.*?\)|[†*]/g, '').replace(/\s+/g, ' ').trim();
  try {
    const { players } = await api<{ players: { id: number; name: string }[] }>(`/api/players/search?q=${encodeURIComponent(clean)}`);
    const hit = players.find((p) => p.name.toLowerCase() === clean.toLowerCase());
    if (hit) useNav.getState().openPlayer(hit.id);
    else useToasts.getState().show('No profile for this player yet.');
  } catch {
    useToasts.getState().show("Couldn't open the profile. Try again.", 'error');
  }
}
