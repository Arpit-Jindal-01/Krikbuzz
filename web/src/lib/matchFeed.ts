import { useEffect } from 'react';
import { useFx, vibrateFor } from '../store/fx';
import { useLive } from '../store/live';
import { useAuth } from '../store/auth';
import { useChat } from '../store/chat';
import { useSettings } from '../store/ui';
import { usePredict } from '../store/predict';
import { useMatch } from '../store/match';
import { celebrationOf, describeBall } from './derive';
import { playCue } from './sound';
import { useNotifs } from '../store/notifs';
import { useStats } from '../store/stats';
import { LiveClient } from './realtime';

/**
 * One match at a time: REST snapshot first, then the WebSocket resumes from the last seq we hold.
 * Order inside every ball handler is: update store → then (live balls only) celebrate.
 */
export function useMatchFeed(matchId: string, attempt = 0) {
  useEffect(() => {
    const m = useMatch.getState();
    m.open(matchId);
    usePredict.getState().reset(matchId);
    useChat.getState().reset(matchId);
    void useChat.getState().load();
    let client: LiveClient | null = null;
    let off: (() => void) | null = null;
    let cancelled = false;

    (async () => {
      const lastSeq = await useMatch.getState().hydrate();
      if (cancelled || lastSeq == null) return;
      void usePredict.getState().loadAll();
      client = new LiveClient({ matchId, initialSeq: lastSeq });
      const live = useLive.getState();
      off = client.on((e) => {
        const match = useMatch.getState();
        if (e.type === 'status') live.setStatus(e.status);
        else if (e.type === 'ball') {
          const fresh = match.ingest(e.ball);
          if (!fresh) return;
          if (!e.replay) {
            useMatch.setState({ lastLiveSeq: e.ball.seq });
            const kind = celebrationOf(e.ball);
            if (kind) {
              useFx.getState().enqueue(kind);
              vibrateFor(kind);
              playCue(kind);
              const n = useNotifs.getState().push;
              if (kind === 'wicket') n({ kind: 'wicket', title: `WICKET! ${e.ball.wicket?.playerOut ?? ''}`.trim(), body: describeBall(e.ball) });
              else n({ kind: 'boundary', title: `${kind === 'six' ? 'SIX' : 'FOUR'}! ${e.ball.batter}`, body: describeBall(e.ball) });
            }
          }
        } else if (e.type === 'synced') {
          live.setSynced(true);
          if (e.resumed) void useChat.getState().load();
          if (e.resumed) void usePredict.getState().loadAll(); // scoring may have happened while away
        } else if (e.type === 'message') {
          const msg = e.msg;
          if (msg.type === 'hello' && typeof msg.serverTime === 'number') usePredict.getState().setSkew(msg.serverTime);
          if ((msg.type === 'hello' || msg.type === 'presence') && typeof (msg.viewers ?? msg.count) === 'number') {
            live.setViewers((msg.viewers ?? msg.count) as number);
          } else if (msg.type === 'commentary' && typeof msg.seq === 'number') {
            match.setCommentary(msg.seq, {
              en: String(msg.en ?? ''),
              hi: msg.hi ? String(msg.hi) : undefined,
              hinglish: msg.hinglish ? String(msg.hinglish) : undefined,
              source: msg.source === 'ai' ? 'ai' : 'template',
            });
          } else if (msg.type === 'summary') {
            void match.loadSummaries();
          } else if (msg.type === 'phase') {
            match.setPhase(msg as never);
            if (msg.state === 'open' && msg.over === 0) useNotifs.getState().push({ kind: 'match', title: `Innings ${msg.innings} is about to begin`, body: 'Predictions are open for over 1.' });
            usePredict.getState().onPhase(msg as never);
          } else if (msg.type === 'chat' && typeof msg.id === 'number') {
            useChat.getState().onChat(msg as never, (msg as { userId?: string }).userId === useAuth.getState().user?.id);
          } else if (msg.type === 'chat_reaction' && typeof msg.messageId === 'number') {
            useChat.getState().onMessageReaction(msg.messageId, msg.reactions as never);
          } else if (msg.type === 'prediction_scored') {
            usePredict.getState().onScored(msg as never);
            if (msg.userId === useAuth.getState().user?.id) {
              const pts = Number(msg.points);
              useNotifs.getState().push({ kind: 'prediction', title: `Over ${Number(msg.over) + 1}: ${pts > 0 ? `+${pts} points` : 'no points'}`, body: pts === 10 ? 'Exact call!' : pts === 3 ? 'So close: you picked the neighbouring range.' : 'Not this time. Next over!' });
              if (pts > 0) playCue('points');
              void useStats.getState().load();
            }
          } else if (msg.type === 'leaderboard' && Array.isArray(msg.top)) {
            const before = usePredict.getState().board?.me?.rank;
            usePredict.getState().onBoard(msg.top as never);
            const after = usePredict.getState().board?.me?.rank;
            if (before && after && before !== after) {
              useNotifs.getState().push({ kind: 'rank', title: after < before ? `You moved up to #${after}` : `You dropped to #${after}`, body: 'Leaderboard updated.', toast: true });
            }
          }
        }
      });
      client.start();
      (window as unknown as { __krik?: unknown }).__krik = { outage: (ms = 8000) => client?.simulateOutage(ms), fx: (k: 'six' | 'four' | 'wicket') => useFx.getState().enqueue(k) };
    })();

    return () => {
      cancelled = true;
      useLive.getState().setSynced(false);
      off?.();
      client?.stop();
    };
  }, [matchId, attempt]);
}
