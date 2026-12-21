import { useEffect } from 'react';
import { useLive } from '../store/live';
import { LiveClient } from './realtime';

/** One WebSocket per app session, feeding the live store. */
export function useLiveFeed(matchId = 'demo') {
  useEffect(() => {
    const client = new LiveClient({ matchId });
    const live = useLive.getState();
    const off = client.on((e) => {
      if (e.type === 'status') live.setStatus(e.status);
      else if (e.type === 'ball') live.setLastBall(e.ball);
      else if (e.type === 'message') {
        const m = e.msg;
        if (m.type === 'hello' && typeof m.viewers === 'number') live.setViewers(m.viewers);
        if (m.type === 'presence' && typeof m.count === 'number') live.setViewers(m.count);
      }
    });
    client.start();
    return () => {
      off();
      client.stop();
    };
  }, [matchId]);
}
