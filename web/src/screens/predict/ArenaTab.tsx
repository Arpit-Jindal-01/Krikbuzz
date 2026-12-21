import { Check, MessageCircle, Radio, Target, Trophy } from 'lucide-react';
import { NextSteps } from '../../components/match/MiniPlayer';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { CountdownRing } from '../../components/ui/Cricket';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Card, SectionTitle } from '../../components/ui/Surface';
import { cn } from '../../lib/cn';
import { useCountUp, useNow } from '../../lib/hooks';
import type { Bucket } from '../../lib/types';
import { useMatch } from '../../store/match';
import { sameOver, usePredict } from '../../store/predict';
import { useNav, useToasts } from '../../store/ui';

const OPTIONS: { id: Bucket; label: string; note: string }[] = [
  { id: '0-5', label: '0–5', note: 'Quiet over' },
  { id: '6-10', label: '6–10', note: 'Par over' },
  { id: '11+', label: '11+', note: 'Big over' },
];
const WINDOW_MS = 15000;

function Points({ value }: { value: number }) {
  return <span className="num">{useCountUp(value)}</span>;
}

export function ArenaTab() {
  const { open, mine, crowd, result, skew, submitting, submit, clearResult } = usePredict();
  const { balls, meta } = useMatch();
  const toast = useToasts((s) => s.show);
  const now = useNow(250);
  const [picked, setPicked] = useState<Bucket | null>(null);
  const [done, setDone] = useState(false);

  const last = balls[balls.length - 1];
  const live = meta?.status === 'live';
  const inPlay = last && !last.score.complete ? { cycle: last.cycle, innings: last.innings, over: last.over } : null;
  // A ball in the over is the truth: once it is bowled the window is shut, whatever the phase message says.
  const openNow = open && !sameOver(open, inPlay) ? open : null;
  const myOpen = openNow ? mine.find((p) => sameOver(p, openNow)) : undefined;
  const myPlay = inPlay ? mine.find((p) => sameOver(p, inPlay)) : undefined;

  useEffect(() => {
    setPicked(null);
    setDone(false);
  }, [openNow?.cycle, openNow?.innings, openNow?.over]);

  useEffect(() => {
    if (result && result.points > 0) toast(`Over ${result.over + 1}: +${result.points} points`, 'success');
  }, [result?.cycle, result?.innings, result?.over]); // eslint-disable-line react-hooks/exhaustive-deps

  const remaining = openNow ? Math.max(0, openNow.closesAt! - (now + skew)) : 0;
  const history = useMemo(() => mine.filter((p) => p.points != null).slice(0, 8), [mine]);
  const chosen = myOpen?.bucket ?? picked;
  const total = crowd?.current && sameOver(crowd.current, inPlay) ? crowd.current.total : 0;

  if (!meta) return <div className="space-y-3 px-4"><Skeleton className="h-40" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  if (!live) return <EmptyState icon={<Target size={24} />} title="No live over to predict" body="Predictions open when a match is in play. Try the live demo match." />;

  const onSubmit = async () => {
    if (!picked) return;
    const ok = await submit(picked);
    if (ok) setDone(true);
  };

  return (
    <div className="space-y-4 px-4 pb-6">
      <Card tone="dark" className="p-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Call the over</div>
            <div className="mt-1 font-heading text-3xl font-bold">{openNow ? `Over ${openNow.over + 1}` : 'Next over…'}</div>
            <div className="mt-2 flex items-center gap-1.5 text-[13px] text-[#ffd479]">
              <Trophy size={14} /> +10 exact · +3 adjacent
            </div>
          </div>
          <CountdownRing remainingMs={remaining} totalMs={WINDOW_MS} size={72}>
            <span className="text-white">{openNow ? `${Math.ceil(remaining / 1000)}s` : '–'}</span>
          </CountdownRing>
        </div>
        <p className="mt-3 text-[13px] text-white/70" aria-live="polite">
          {!openNow ? 'The next over opens in a moment.' : myOpen ? 'Locked in. Good luck!' : remaining <= 0 ? 'Locking…' : 'How many runs will this over produce?'}
        </p>
      </Card>

      {result && (
        <Card tone={result.points > 0 ? 'surface' : 'brand'} className={cn('animate-pop p-4', result.points > 0 && 'gold-card')}>
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">Over {result.over + 1} result</div>
              <p className="mt-1 text-[15px]">
                {result.actual} runs · you picked <span className="font-semibold">{result.bucket}</span>
              </p>
            </div>
            <div className="text-right">
              <div className="font-heading text-3xl font-bold text-brand">+<Points value={result.points} /></div>
              <div className="text-[11px] text-muted">{result.points === 10 ? 'Exact!' : result.points === 3 ? 'So close' : 'Missed'}</div>
            </div>
          </div>
          <button onClick={clearResult} className="mt-2 text-xs font-medium text-muted underline">Dismiss</button>
        </Card>
      )}

      <div className="grid gap-3" role="radiogroup" aria-label="Runs in the next over">
        {OPTIONS.map((o) => {
          const sel = chosen === o.id;
          const disabled = !openNow || !!myOpen || remaining <= 0;
          return (
            <button
              key={o.id}
              role="radio"
              aria-checked={sel}
              disabled={disabled && !sel}
              onClick={() => !disabled && setPicked(o.id)}
              className={cn(
                'flex items-center justify-between rounded-2xl border-2 px-5 py-4 text-left transition duration-200',
                sel ? 'scale-[1.02] border-brand bg-brand/10 shadow-[0_10px_26px_-12px_rgb(108_63_245/0.6)]' : 'border-line bg-surface shadow-[0_6px_18px_-14px_rgb(40_20_120/0.4)]',
                disabled && !sel && 'opacity-50',
                !disabled && !sel && 'active:scale-[0.98]',
              )}
            >
              <div>
                <div className="num text-[28px] font-bold leading-none">{o.label} <span className="font-sans text-sm font-normal text-muted">runs</span></div>
                <div className="mt-1 text-[13px] text-muted">{o.note}</div>
              </div>
              <span className={cn('grid size-8 place-items-center rounded-full border-2 transition', sel ? 'border-brand bg-brand text-bg' : 'border-line text-transparent')}>
                <Check size={16} strokeWidth={3} />
              </span>
            </button>
          );
        })}
      </div>

      {myOpen ? (
        <Button block variant="secondary" disabled icon={<Check size={18} />}>Locked in: {myOpen.bucket} runs</Button>
      ) : (
        <Button block onClick={onSubmit} loading={submitting} disabled={!picked || !openNow || remaining <= 0}>
          {done ? 'Locked in' : picked ? `Lock in ${picked} runs` : 'Pick a range'}
        </Button>
      )}

      {inPlay && (
        <section>
          <SectionTitle>Over {inPlay.over + 1} in play</SectionTitle>
          <Card className="p-4">
            <p className="text-[13px] text-muted">
              {myPlay ? <>Your pick: <span className="font-semibold text-ink">{myPlay.bucket} runs</span>. Predictions are locked while the over is bowled.</> : 'Predictions are locked while the over is bowled.'}
            </p>
            {crowd?.current && sameOver(crowd.current, inPlay) && (
              <div className="mt-3 space-y-2.5" aria-label="What fans predicted">
                {OPTIONS.map((o) => {
                  const n = crowd.current!.buckets[o.id];
                  const pct = total ? Math.round((n / total) * 100) : 0;
                  return (
                    <div key={o.id}>
                      <div className="mb-1 flex justify-between text-[12px]">
                        <span className={cn('font-medium', myPlay?.bucket === o.id && 'text-brand')}>{o.label} runs{myPlay?.bucket === o.id ? ' · you' : ''}</span>
                        <span className="num text-muted">{pct}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-elevated">
                        <div className={cn('h-full origin-left rounded-full transition-transform duration-500', myPlay?.bucket === o.id ? 'bg-brand' : 'bg-[#b9a8fa]')} style={{ transform: `scaleX(${pct / 100})`, width: '100%' }} />
                      </div>
                    </div>
                  );
                })}
                <p className="pt-1 text-[11px] text-muted">{total} fan{total === 1 ? '' : 's'} predicted this over</p>
              </div>
            )}
            {crowd?.current && sameOver(crowd.current, inPlay) && total === 0 && <p className="mt-2 text-[13px] text-muted">Nobody predicted this over.</p>}
          </Card>
        </section>
      )}

      <section>
        <SectionTitle>My predictions</SectionTitle>
        {history.length === 0 ? (
          <Card className="p-4 text-sm text-muted">Your scored predictions will appear here.</Card>
        ) : (
          <Card className="divide-y divide-line">
            {history.map((p) => (
              <div key={`${p.cycle}-${p.innings}-${p.over}`} className="flex items-center justify-between px-4 py-3 text-sm">
                <div>
                  <div className="font-medium">Over {p.over + 1} <span className="text-muted">· {p.bucket}</span></div>
                  <div className="text-xs text-muted">{p.actual} runs scored</div>
                </div>
                <span className={cn('num rounded-full px-2.5 py-1 text-sm font-bold', p.points === 10 ? 'bg-success/15 text-success' : p.points === 3 ? 'bg-brand/10 text-brand' : 'bg-elevated text-muted')}>
                  {p.points ? `+${p.points}` : '0'}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>
      <NextSteps items={[
        { icon: <Radio size={16} />, label: 'Watch it live', hint: 'See the over unfold', onClick: () => useNav.getState().go('live') },
        { icon: <MessageCircle size={16} />, label: 'Talk about it', hint: 'Fan Zone chat', onClick: () => useNav.getState().go('fans') },
      ]} />
    </div>
  );
}
