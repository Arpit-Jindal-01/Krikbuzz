import { useMemo } from 'react';
import { BallRow, BattersCard, BowlerCard, InsightCard, Stat } from '../../components/match/Parts';
import { RollingNumber, TeamCrest } from '../../components/ui/Cricket';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { battingTeamOf, currentInnings, describeBall, inningsBalls, liveView, resultOf } from '../../lib/derive';
import { useFx } from '../../store/fx';
import { useMatch } from '../../store/match';
import { cn } from '../../lib/cn';
import { Clock, MessageCircle, Sparkles, Target } from 'lucide-react';
import { NextSteps } from '../../components/match/MiniPlayer';
import { useLive } from '../../store/live';
import { useNav } from '../../store/ui';

const KIND_LABEL = { batting: 'Batting', bowling: 'Bowling', turning_point: 'Turning point' } as const;

/** Three deterministic highlights of each finished innings in this cycle (wording may be AI-polished, facts never are). */
function SummaryCard({ cycle }: { cycle: number }) {
  const summaries = useMatch((s) => s.summaries).filter((s) => s.cycle === cycle).sort((a, b) => b.innings - a.innings);
  if (!summaries.length) return null;
  return (
    <>
      {summaries.map((s) => (
        <Card key={s.innings} tone="brand" className="animate-fade-up p-4">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand">Innings {s.innings} summary</div>
            {s.highlights.some((h) => h.source === 'ai') && <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-semibold text-brand">AI wording</span>}
          </div>
          <p className="mt-1.5 text-[15px] font-semibold leading-snug">{s.headline}</p>
          <ul className="mt-3 space-y-2.5">
            {s.highlights.map((h) => (
              <li key={h.kind} className="rounded-xl bg-surface px-3 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">{KIND_LABEL[h.kind]}</div>
                <div className="mt-0.5 text-[14px] leading-snug">{h.text}</div>
                <div className="mt-1 text-[11px] text-muted">Based on {h.receipts.length} {h.receipts.length === 1 ? 'ball' : 'balls'}</div>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </>
  );
}

export function LiveTab() {
  const goTab = useNav((n) => n.go);
  const viewers = useLive((l) => l.viewers);
  const { meta, balls, commentary, lastLiveSeq } = useMatch();
  const fxKind = useFx((f) => f.current?.kind);
  const innings = currentInnings(balls);
  const inn = useMemo(() => inningsBalls(balls, innings), [balls, innings]);
  const last = balls[balls.length - 1];
  const view = useMemo(
    () => (meta ? liveView(inn, { ...meta.config, target: last?.score.target ?? null }) : null),
    [inn, meta, last],
  );

  if (!meta) return <div className="space-y-3 px-4"><Skeleton className="h-44" /><Skeleton className="h-16" /><Skeleton className="h-28" /></div>;
  if (!last || !view) {
    return (
      <EmptyState
        icon={<Clock size={24} />}
        title={meta.status === 'upcoming' ? 'Match not started' : 'No balls yet'}
        body={meta.startsAt && meta.status === 'upcoming' ? `Starts ${new Date(meta.startsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Ball-by-ball updates will appear here.'}
      />
    );
  }

  const s = last.score;
  const team = battingTeamOf(meta, innings);
  const result = resultOf(meta, last);
  const maxBalls = meta.config.maxOvers * 6;
  const chase = s.target != null;
  const status =
    result ??
    (chase && !s.complete
      ? `Need ${s.runsNeeded} from ${s.ballsLeft} ball${s.ballsLeft === 1 ? '' : 's'}${s.rrr != null ? ` · RRR ${s.rrr.toFixed(2)}` : ''}`
      : s.complete
        ? 'Innings complete'
        : null);
  const line = commentary[last.seq]?.en ?? describeBall(last);
  const source = commentary[last.seq]?.source ?? null;

  const facts: string[] = [];
  if (view.lastOver) facts.push(`Over ${view.lastOver.over + 1}: ${view.lastOver.runs} run${view.lastOver.runs === 1 ? '' : 's'}${view.lastOver.wickets ? `, ${view.lastOver.wickets} wkt` : ''}`);
  if (view.card.currentPartnership) facts.push(`Partnership ${view.card.currentPartnership.runs} (${view.card.currentPartnership.balls})`);
  const top = [...view.card.batting].sort((a, b) => b.runs - a.runs)[0];
  if (top && top.runs > 0) facts.push(`Top: ${top.name} ${top.runs}`);

  return (
    <div className="space-y-3 px-4 pb-6">
      <Card tone="dark" className={cn('p-5', fxKind && `bloom-${fxKind}`)}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <TeamCrest short={team.short} color={team.color} size={34} />
            <div>
              <div className="font-heading text-[15px] font-semibold leading-tight">{team.name}</div>
              <div className="text-[11px] text-white/60">{innings === 1 ? '1st innings' : '2nd innings'}</div>
            </div>
          </div>
          {!s.complete && (
            <span className="flex items-center gap-1.5 rounded-full bg-[#e5384b] px-2.5 py-1 text-[11px] font-bold tracking-wider text-white"><span className="size-1.5 animate-pulse-live rounded-full bg-white" /> DEMO</span>
          )}
        </div>
        <div className="mt-4 flex items-end justify-between">
          <div className="flex items-baseline text-[58px] font-bold leading-none">
            <RollingNumber value={s.runs} />
            <span className="mx-1 text-white/35">/</span>
            <RollingNumber value={s.wkts} />
          </div>
          <div className="pb-1 text-right">
            <div className="num text-xl font-bold">{s.overs}</div>
            <div className="text-[11px] text-white/60">of {meta.config.maxOvers} overs</div>
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <Stat dark label="CRR" value={s.rr.toFixed(2)} />
          {chase ? (
            <>
              <Stat dark label="Target" value={s.target} />
              <Stat dark label="RRR" value={s.rrr != null ? s.rrr.toFixed(2) : '–'} tone="gold" />
            </>
          ) : (
            <Stat dark label="Balls left" value={Math.max(0, maxBalls - s.legalBalls)} />
          )}
        </div>
        {status && (
          <p className="mt-3 text-[13px] font-medium text-[#ffd479]" aria-live="polite">{status}</p>
        )}
      </Card>

      <NextSteps items={[
        { icon: <Target size={16} />, label: 'Predict the over', hint: '+10 exact · +3 close', onClick: () => goTab('predict') },
        { icon: <MessageCircle size={16} />, label: 'Fan Zone', hint: viewers > 1 ? `${viewers} fans here` : 'Chat live', onClick: () => goTab('fans') },
        { icon: <Sparkles size={16} />, label: 'Ask the match', hint: 'Grounded answers', onClick: () => goTab('ask') },
      ]} />

      <SummaryCard cycle={meta.cycle} />

      <Card className="p-4">
        <BallRow balls={view.last6} newestSeq={lastLiveSeq} label="Last 6 balls" />
      </Card>

      <BattersCard batters={view.batters} />
      <BowlerCard bowler={view.bowler} />
      <InsightCard line={line} source={source} facts={facts} />
    </div>
  );
}
