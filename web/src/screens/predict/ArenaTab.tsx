import { AlertTriangle, Check, ChevronRight, Lock, Target, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { CountdownRing, TeamCrest } from '../../components/ui/Cricket';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { cn } from '../../lib/cn';
import { battingTeamOf, totalOf } from '../../lib/derive';
import { useCountUp, useNow } from '../../lib/hooks';
import type { Bucket } from '../../lib/types';
import { useAuth } from '../../store/auth';
import { useMatch } from '../../store/match';
import { sameOver, usePredict } from '../../store/predict';
import { useNav } from '../../store/ui';
import { LeaderboardPreview } from '../home/HomeScreen';
import { actualBucket, BUCKET_INFO, bucketLabel, HistoryRow, outcomeOf } from './shared';

const WINDOW_MS = 15000;
const H = 'mb-2.5 mt-1 font-heading text-[13px] font-bold uppercase tracking-[0.1em] text-muted';

function MatchCard() {
  const { meta, balls } = useMatch();
  const go = useNav((n) => n.go);
  if (!meta) return <Skeleton className="h-[104px]" />;
  const last = balls[balls.length - 1];
  const team = last ? battingTeamOf(meta, last.innings) : null;
  const status = meta.status === 'live' ? (last?.score.complete ? 'FINISHED' : 'LIVE') : meta.status === 'completed' ? 'COMPLETED' : 'UPCOMING';
  return (
    <button onClick={() => go('live')} aria-label="Open the Live Match Centre" className="block w-full text-left active:scale-[0.99]">
      <Card className="flex items-center gap-3 p-4">
        <TeamCrest short={(team ?? meta.teams.a).short} color={(team ?? meta.teams.a).color} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider', status === 'LIVE' ? 'bg-wicket/15 text-wicket' : 'bg-white/10 text-muted')}>{status}</span>
            <span className="truncate text-[11px] text-muted">{meta.teams.a.short} vs {meta.teams.b.short}{last ? ` · Innings ${last.innings}` : ''}</span>
          </div>
          <div className="mt-1 truncate text-[13px] font-semibold">{team ? team.name : `${meta.teams.a.name} vs ${meta.teams.b.name}`}</div>
        </div>
        {last ? (
          <div className="text-right">
            <div className="num text-[26px] font-bold leading-none">{last.score.runs}/{last.score.wkts}</div>
            <div className="num mt-1 text-[11px] text-muted">{last.score.overs} ov</div>
          </div>
        ) : <span className="text-[12px] text-muted">Not started</span>}
        <ChevronRight size={16} className="shrink-0 text-muted" />
      </Card>
    </button>
  );
}

function Perf({ label, value, suffix }: { label: string; value: number; suffix?: string }) {
  const v = useCountUp(value);
  return (
    <Card className="flex-1 px-3 py-3 text-center">
      <div className="num text-[22px] font-bold leading-none text-lime">{v}{suffix}</div>
      <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</div>
    </Card>
  );
}

function Performance() {
  const totals = usePredict((s) => s.totals);
  const signedIn = useAuth((s) => !!s.token);
  return (
    <div>
      <div className="flex gap-2.5">
        <Perf label="Points" value={totals?.points ?? 0} />
        <Perf label="Predictions" value={totals?.total ?? 0} />
        <Perf label="Accuracy" value={totals?.accuracy ?? 0} suffix="%" />
      </div>
      {!signedIn && <p className="mt-2 text-center text-[11.5px] text-muted">Sign in to start building your record.</p>}
    </div>
  );
}

function CallTheOver() {
  const { open, mine, crowd, result, skew, submitting, submitError, submit, clearResult, clearError } = usePredict();
  const { balls, meta } = useMatch();
  const now = useNow(250);
  const [picked, setPicked] = useState<Bucket | null>(null);

  const last = balls[balls.length - 1];
  const live = meta?.status === 'live';
  const inPlay = last && !last.score.complete ? { cycle: last.cycle, innings: last.innings, over: last.over } : null;
  // A ball in the over is the truth: once it is bowled the window is shut, whatever the phase message says.
  const openNow = open && !sameOver(open, inPlay) ? open : null;
  const myOpen = openNow ? mine.find((p) => sameOver(p, openNow)) : undefined;
  const myPlay = inPlay ? mine.find((p) => sameOver(p, inPlay)) : undefined;
  const remaining = openNow ? Math.max(0, openNow.closesAt! - (now + skew)) : 0;
  const closed = !!openNow && !myOpen && remaining <= 0;
  const canPick = !!openNow && !myOpen && remaining > 0 && !submitting;
  const chosen = myOpen?.bucket ?? picked;

  useEffect(() => { setPicked(null); }, [openNow?.cycle, openNow?.innings, openNow?.over]);
  useEffect(() => { if (picked) clearError(); }, [picked]); // eslint-disable-line react-hooks/exhaustive-deps

  const overBalls = inPlay ? balls.filter((b) => b.innings === inPlay.innings && b.over === inPlay.over) : [];
  const overRuns = overBalls.reduce((n, b) => n + totalOf(b), 0);
  const overLegal = overBalls.filter((b) => b.legal).length;
  const target = openNow ? `Innings ${openNow.innings} · Over ${openNow.over + 1}` : inPlay ? `Innings ${inPlay.innings} · Over ${inPlay.over + 1}` : null;
  const total = crowd?.current && sameOver(crowd.current, inPlay) ? crowd.current.total : 0;

  if (!meta) return <Skeleton className="h-[420px]" />;
  if (!live) {
    return (
      <Card className="py-2">
        <EmptyState icon={<Target size={24} />} title="No prediction round right now" body="Predictions open when a match is in play. The simulated demo match runs all day, so check back in a moment." />
      </Card>
    );
  }

  const info = !openNow
    ? { icon: <Lock size={15} />, tone: 'text-gold', text: inPlay ? `Over ${inPlay.over + 1} is being bowled, so predictions are locked. The next over opens as soon as it ends.` : 'The next over opens in a moment.' }
    : myOpen
      ? { icon: <Check size={15} />, tone: 'text-success', text: `Prediction submitted: ${bucketLabel(myOpen.bucket)}. It is locked and cannot be changed.` }
      : closed
        ? { icon: <Lock size={15} />, tone: 'text-gold', text: 'The window closed because the over is about to start. Your pick can no longer be changed.' }
        : { icon: <Target size={15} />, tone: 'text-muted', text: 'Pick a range, then submit before the over starts.' };

  return (
    <div className="space-y-3">
      {result && (
        <Card className={cn('animate-pop p-4', result.points === 10 ? 'border-success/40' : result.points === 3 ? 'border-gold/40' : 'border-line')}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-lime">Over {result.over + 1} result</div>
              <p className="mt-1 text-[14px]">Actual runs <b className="num">{result.actual}</b> <span className="text-muted">({actualBucket(result.actual)})</span></p>
              <p className="text-[13px] text-muted">You predicted <b className="text-ink">{bucketLabel(result.bucket)}</b></p>
              <p className={cn('mt-1 text-[13px] font-semibold', result.points === 10 ? 'text-success' : result.points === 3 ? 'text-gold' : 'text-wicket')}>
                {result.points === 10 ? 'Exact prediction' : result.points === 3 ? 'Adjacent prediction' : 'Incorrect prediction'}
              </p>
            </div>
            <ResultPoints value={result.points} />
          </div>
          <button onClick={clearResult} className="mt-2 text-[12px] font-medium text-muted underline">Dismiss</button>
        </Card>
      )}

      <Card className="overflow-hidden border-lime/20">
        <div className="relative bg-gradient-to-br from-elevated to-surface p-5">
          <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-lime/10 blur-3xl" />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <div className="font-heading text-[12px] font-bold uppercase tracking-[0.16em] text-lime">Call the over</div>
              <h2 className="mt-1.5 font-heading text-[17px] font-bold leading-snug">HOW MANY RUNS WILL BE SCORED IN THE NEXT OVER?</h2>
              {target && <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-semibold">{target}</div>}
            </div>
            {openNow && (
              <CountdownRing remainingMs={remaining} totalMs={WINDOW_MS} size={64}>
                <span className="num text-[13px] font-bold">{myOpen ? <Check size={18} className="text-success" /> : closed ? <Lock size={14} /> : `${Math.ceil(remaining / 1000)}s`}</span>
              </CountdownRing>
            )}
          </div>
        </div>

        <div className="space-y-2.5 p-4" role="radiogroup" aria-label="Runs in the next over">
          {BUCKET_INFO.map((o) => {
            const sel = chosen === o.id;
            return (
              <button
                key={o.id}
                role="radio"
                aria-checked={sel}
                disabled={!canPick}
                onClick={() => setPicked(o.id)}
                className={cn(
                  'flex min-h-[76px] w-full items-center justify-between rounded-2xl border-2 px-4 py-3 text-left transition duration-150',
                  sel ? 'scale-[1.015] border-lime bg-lime/10 shadow-[0_0_26px_-8px_rgb(199_243_107/0.55)]' : 'border-line bg-elevated',
                  canPick && !sel && 'active:scale-[0.97]',
                  !canPick && !sel && 'opacity-45',
                )}
              >
                <div>
                  <div className="num text-[28px] font-bold leading-none">{o.label} <span className="font-sans text-[13px] font-normal text-muted">RUNS</span></div>
                  <div className="mt-1 text-[12.5px] text-muted">{o.note}</div>
                </div>
                <span className={cn('grid size-8 shrink-0 place-items-center rounded-full border-2 transition duration-150', sel ? 'scale-100 border-lime bg-lime text-on-brand' : 'scale-90 border-white/20 text-transparent')}>
                  <Check size={17} strokeWidth={3} />
                </span>
              </button>
            );
          })}

          {submitError && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-wicket/30 bg-wicket/10 px-3 py-2.5 text-[13px] text-wicket">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>{submitError.message}{!submitError.retry && ' This prediction was not saved.'}</span>
            </div>
          )}

          {myOpen ? (
            <Button block variant="secondary" disabled icon={<Check size={18} className="animate-pop text-success" />}>PREDICTION SUBMITTED</Button>
          ) : (
            <Button block loading={submitting} disabled={!picked || !canPick || (!!submitError && !submitError.retry)} onClick={() => picked && void submit(picked)} className="uppercase tracking-wide">
              {submitting ? 'Submitting…' : submitError?.retry ? 'Try again' : 'Submit prediction'}
            </Button>
          )}

          <p className={cn('flex items-start gap-2 pt-1 text-[12.5px] leading-snug', info.tone)} aria-live="polite"><span className="mt-0.5 shrink-0">{info.icon}</span>{info.text}</p>
        </div>
      </Card>

      {inPlay && (
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="font-heading text-[14px] font-semibold">Over {inPlay.over + 1} in play</span>
            <span className="num text-[13px] text-muted">{overRuns} runs · {overLegal}/6 balls</span>
          </div>
          <p className="mt-1 text-[12.5px] text-muted">{myPlay ? <>Your pick: <b className="text-ink">{bucketLabel(myPlay.bucket)}</b>. {overLegal < 6 ? `${overRuns} runs so far.` : ''}</> : 'You did not predict this over.'}</p>
          {crowd?.current && sameOver(crowd.current, inPlay) && total > 0 && (
            <div className="mt-3 space-y-2" aria-label="What fans predicted">
              {BUCKET_INFO.map((o) => {
                const pct = Math.round((crowd.current!.buckets[o.id] / total) * 100);
                return (
                  <div key={o.id}>
                    <div className="mb-1 flex justify-between text-[12px]"><span className={cn(myPlay?.bucket === o.id && 'font-semibold text-lime')}>{o.label} runs{myPlay?.bucket === o.id ? ' · you' : ''}</span><span className="num text-muted">{pct}%</span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-elevated"><div className={cn('h-full origin-left rounded-full transition-transform duration-500', myPlay?.bucket === o.id ? 'bg-lime' : 'bg-white/30')} style={{ transform: `scaleX(${pct / 100})`, width: '100%' }} /></div>
                  </div>
                );
              })}
              <p className="text-[11px] text-muted">{total} fan{total === 1 ? '' : 's'} predicted this over</p>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function ResultPoints({ value }: { value: number }) {
  const v = useCountUp(value);
  return <div className="shrink-0 text-right"><div className={cn('num text-[34px] font-bold leading-none', value === 10 ? 'text-success' : value === 3 ? 'text-gold' : 'text-muted')}>+{v}</div><div className="mt-1 text-[10px] uppercase tracking-wider text-muted">points</div></div>;
}

function Scoring() {
  const rows: [string, string, string, string][] = [
    ['Exact prediction', 'Your range matches the actual runs', '+10', 'text-success bg-success/15'],
    ['Adjacent prediction', 'One range away from the actual runs', '+3', 'text-gold bg-gold/15'],
    ['Incorrect prediction', 'Two ranges away', '0', 'text-muted bg-white/10'],
  ];
  return (
    <Card className="overflow-hidden border-gold/20">
      <ul className="divide-y divide-line">
        {rows.map(([t, d, p, c]) => (
          <li key={t} className="flex items-center gap-3 px-4 py-3">
            <span className={cn('num grid h-9 min-w-[48px] place-items-center rounded-xl px-2 text-[16px] font-bold', c)}>{p}</span>
            <div><div className="text-[14px] font-semibold">{t}</div><div className="text-[12px] text-muted">{d}</div></div>
          </li>
        ))}
      </ul>
      <p className="border-t border-line bg-white/[0.03] px-4 py-2.5 text-[11.5px] leading-relaxed text-muted">One prediction per over. Predictions close when the over's first ball is bowled and cannot be edited. Ranges: 0–5, 6–10 and 11+.</p>
    </Card>
  );
}

function RecentHistory() {
  const mine = usePredict((s) => s.mine);
  const meta = useMatch((s) => s.meta);
  const signedIn = useAuth((s) => !!s.token);
  const { setIntent } = useNav();
  const recent = useMemo(() => mine.slice(0, 4), [mine]);
  const name = meta ? `${meta.teams.a.short} vs ${meta.teams.b.short}` : 'Match';
  return (
    <Card className="overflow-hidden">
      {!recent.length ? (
        <p className="px-4 py-5 text-center text-[13px] text-muted">{signedIn ? 'Your predictions will appear here after your first pick.' : 'Sign in to track your predictions.'}</p>
      ) : (
        <ul className="divide-y divide-line">{recent.map((p) => <HistoryRow key={`${p.cycle}-${p.innings}-${p.over}`} p={p} matchName={name} />)}</ul>
      )}
      {recent.length > 0 && outcomeOf(recent[0]) && (
        <button onClick={() => setIntent({ predictTab: 'history' })} className="flex h-11 w-full items-center justify-center gap-1 border-t border-line text-[13px] font-semibold text-lime active:bg-white/5">View All History <ChevronRight size={16} /></button>
      )}
    </Card>
  );
}

export function ArenaTab() {
  return (
    <div className="space-y-4 px-4 pb-8">
      <MatchCard />
      <Performance />
      <CallTheOver />
      <section><h3 className={H}>How scoring works</h3><Scoring /></section>
      <section><h3 className={H}><Trophy size={13} className="mr-1.5 inline text-gold" />Top predictors</h3><LeaderboardPreview /></section>
      <section><h3 className={H}>My prediction history</h3><RecentHistory /></section>
    </div>
  );
}
