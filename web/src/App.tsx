import { useEffect, useRef, useState } from 'react';
import { APP_NAME } from '@krik/shared';

interface Ball {
  seq: number; cycle: number; innings: number; over: number; ballInOver: number; legal: boolean;
  batter: string; bowler: string; runsBat: number; extras: number; extraType: string | null;
  wicket: { kind: string; playerOut: string } | null;
  score: { runs: number; wkts: number; overs: string; rr: number; target?: number; rrr?: number };
  ts: number;
}

const label = (b: Ball) =>
  b.wicket ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : String(b.runsBat + (b.extraType ? b.extras : 0));

// Temporary dev view of the live stream; the real UI arrives in blocks 3-4.
export function App() {
  const [balls, setBalls] = useState<Ball[]>([]);
  const [status, setStatus] = useState('connecting…');
  const lastSeq = useRef(0);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const add = (b: Ball) => {
      if (b.seq <= lastSeq.current) return; // dedupe by seq
      lastSeq.current = b.seq;
      setBalls((prev) => [...prev, b].slice(-30));
    };
    const open = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/ws?matchId=demo&since=${lastSeq.current}`);
      ws.onopen = () => setStatus('live');
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === 'ball') add(m);
      };
      ws.onclose = () => {
        if (stopped) return;
        setStatus('reconnecting…');
        timer = setTimeout(open, 1000);
      };
    };
    // Start 30 balls back so there is something to see immediately.
    fetch('/api/matches/demo')
      .then((r) => r.json())
      .then((j) => {
        lastSeq.current = Math.max(0, j.match.lastSeq - 30);
        open();
      });
    return () => {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);

  const last = balls[balls.length - 1];
  return (
    <main style={{ padding: 24, maxWidth: 520, margin: '0 auto', fontFamily: 'system-ui' }}>
      <h1 style={{ color: '#C7F36B', marginBottom: 4 }}>{APP_NAME}</h1>
      <p style={{ color: '#91A0B1', marginTop: 0 }}>dev stream · {status}</p>
      {last && (
        <>
          <div style={{ fontSize: 56, fontFamily: 'ui-monospace, monospace', fontWeight: 700 }}>
            {last.score.runs}/{last.score.wkts}{' '}
            <span style={{ fontSize: 22, color: '#91A0B1' }}>({last.score.overs} ov)</span>
          </div>
          <p style={{ color: '#91A0B1' }}>
            Innings {last.innings} · RR {last.score.rr}
            {last.score.target ? ` · Target ${last.score.target} · RRR ${last.score.rrr ?? '-'}` : ''}
          </p>
        </>
      )}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '12px 0' }}>
        {balls.slice(-12).map((b) => (
          <span key={b.seq} style={{
            width: 34, height: 34, borderRadius: 17, display: 'grid', placeItems: 'center', fontWeight: 700,
            background: b.wicket ? '#F05B66' : b.runsBat >= 4 ? '#C7F36B' : '#1B2735',
            color: b.runsBat >= 4 && !b.wicket ? '#090E16' : '#F5F7FA',
          }}>{label(b)}</span>
        ))}
      </div>
      <ol reversed style={{ color: '#91A0B1', fontSize: 13, paddingLeft: 24 }}>
        {[...balls].reverse().slice(0, 8).map((b) => (
          <li key={b.seq}>
            #{b.seq} {b.over}.{b.legal ? b.ballInOver : '·'} {b.bowler} to {b.batter}:{' '}
            {b.wicket ? `OUT (${b.wicket.kind})` : `${label(b)} run(s)`}
          </li>
        ))}
      </ol>
    </main>
  );
}
