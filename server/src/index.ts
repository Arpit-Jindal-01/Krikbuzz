import { buildApp } from './app.js';
import { attachWs } from './ws.js';

const port = Number(process.env.PORT ?? 3000);
const app = await buildApp({ logger: true });
attachWs(app.server);
await app.listen({ port, host: '0.0.0.0' });
