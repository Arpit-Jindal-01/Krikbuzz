import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';

export function attachWs(server: Server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.send(
        JSON.stringify({
          type: 'hello',
          matchId: url.searchParams.get('matchId') ?? 'demo',
          lastSeq: 0,
          phase: null,
        }),
      );
    });
  });

  return wss;
}
