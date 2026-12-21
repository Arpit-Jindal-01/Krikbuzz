import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import type { FastifyInstance } from 'fastify';

export interface Msg { type: string; seq?: number; [k: string]: unknown }

export async function listen(app: FastifyInstance): Promise<number> {
  await app.listen({ port: 0, host: '127.0.0.1' });
  return (app.server.address() as AddressInfo).port;
}

export class TestClient {
  ws: WebSocket;
  msgs: Msg[] = [];
  closed = false;
  private waiters: (() => void)[] = [];

  constructor(port: number, query: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws?${query}`);
    this.ws.on('message', (d) => {
      this.msgs.push(JSON.parse(d.toString()));
      this.waiters.forEach((w) => w());
    });
    this.ws.on('close', () => {
      this.closed = true;
      this.waiters.forEach((w) => w());
    });
  }

  get balls(): Msg[] {
    return this.msgs.filter((m) => m.type === 'ball');
  }

  /** Resolve when pred() is true (checked on each message / close); reject on timeout. */
  async until(pred: () => boolean, ms = 5000): Promise<void> {
    const start = Date.now();
    while (!pred()) {
      if (Date.now() - start > ms) throw new Error(`timeout; got ${this.msgs.length} msgs: ${JSON.stringify(this.msgs.slice(-3))}`);
      await new Promise<void>((r) => {
        const t = setTimeout(r, 25);
        this.waiters.push(() => {
          clearTimeout(t);
          r();
        });
      });
    }
  }

  close() {
    this.ws.close();
  }
}

export const seqsOf = (msgs: Msg[]) => msgs.map((m) => m.seq as number);
export const isContiguous = (seqs: number[]) => seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1);
