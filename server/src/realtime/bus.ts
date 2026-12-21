/** Pub/sub abstraction. In-memory now; a Redis implementation drops in for multi-instance (G1). */
export type BusHandler = (raw: string) => void;

export interface Bus {
  publish(channel: string, raw: string): Promise<void> | void;
  subscribe(channel: string, handler: BusHandler): () => void;
  close?(): Promise<void> | void;
}

export class MemoryBus implements Bus {
  private subs = new Map<string, Set<BusHandler>>();

  publish(channel: string, raw: string): void {
    const set = this.subs.get(channel);
    if (!set) return;
    for (const h of [...set]) {
      try {
        h(raw);
      } catch (e) {
        console.error('[bus] handler error', e);
      }
    }
  }

  subscribe(channel: string, handler: BusHandler): () => void {
    let set = this.subs.get(channel);
    if (!set) this.subs.set(channel, (set = new Set()));
    set.add(handler);
    return () => {
      set!.delete(handler);
    };
  }
}

export const matchChannel = (matchId: string) => `match:${matchId}`;
