import { useEffect, useState } from 'react';
import { APP_NAME } from '@krik/shared';

export function App() {
  const [health, setHealth] = useState('checking…');
  const [ws, setWs] = useState('connecting…');

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((j) => setHealth(j.status))
      .catch(() => setHealth('error'));

    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = new WebSocket(`${proto}://${location.host}/ws?matchId=demo&since=0`);
    sock.onmessage = (e) => setWs(`${JSON.parse(e.data).type} received`);
    sock.onerror = () => setWs('error');
    return () => sock.close();
  }, []);

  return (
    <main style={{ padding: 24 }}>
      <h1 style={{ color: '#C7F36B' }}>{APP_NAME}</h1>
      <p>API health: <b>{health}</b></p>
      <p>WebSocket: <b>{ws}</b></p>
    </main>
  );
}
