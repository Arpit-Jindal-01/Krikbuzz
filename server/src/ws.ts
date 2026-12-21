import type { Server } from 'node:http';
import type { Hub } from './realtime/hub.js';

export function attachWs(server: Server, hub: Hub) {
  server.on('upgrade', (req, socket, head) => hub.handleUpgrade(req, socket, head));
}
