import type { BallMsg } from './realtime';
import type { MatchMeta, Squads } from './types';

/** Last match state, kept in IndexedDB so the scorecard opens with no network. */
export interface Snapshot {
  matchId: string;
  meta: MatchMeta;
  squads: Squads | null;
  balls: BallMsg[];
  cycle: number | null;
  savedAt: number;
}

const DB = 'krikbuzz';
const STORE = 'snapshots';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'matchId' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSnapshot(s: Snapshot): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(s);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    db.close();
  } catch {
    /* private mode or quota: offline copy is a nicety, never an error */
  }
}

export async function loadSnapshot(matchId: string): Promise<Snapshot | null> {
  try {
    const db = await open();
    const out = await new Promise<Snapshot | null>((res, rej) => {
      const r = db.transaction(STORE).objectStore(STORE).get(matchId);
      r.onsuccess = () => res((r.result as Snapshot) ?? null);
      r.onerror = () => rej(r.error);
    });
    db.close();
    return out;
  } catch {
    return null;
  }
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
