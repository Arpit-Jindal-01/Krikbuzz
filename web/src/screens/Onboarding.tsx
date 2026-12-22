import { ArrowRight, Check, MessageCircle, Trophy } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Stadium } from '../components/Stadium';
import { Avatar, BallChip } from '../components/ui/Cricket';
import { Button } from '../components/ui/Button';
import { LivePill } from '../components/ui/Logo';
import { cn } from '../lib/cn';

function ScoreArt() {
  return (
    <div className="w-[260px] animate-pop rounded-2xl border border-line bg-surface/90 p-4 shadow-2xl backdrop-blur">
      <div className="flex items-center justify-between">
        <LivePill />
        <span className="num text-[11px] text-muted">17.2 ov</span>
      </div>
      <div className="mt-2 flex items-end justify-between">
        <span className="font-heading text-sm font-semibold text-muted">IND</span>
        <span className="num text-[40px] font-bold leading-none">184<span className="text-muted">/4</span></span>
      </div>
      <div className="mt-3 flex gap-1.5">
        {[1, 4, 6, 'W', 2, 0].map((v, i) => (
          <BallChip key={i} value={v as number | 'W'} highlight={i === 5} />
        ))}
      </div>
      <p className="mt-3 rounded-lg bg-elevated px-3 py-2 text-[12px] text-muted">
        <span className="text-brand">4</span> · Tucked away through mid-wicket for two.
      </p>
    </div>
  );
}

function PredictArt() {
  const opts = [['0–5', 'runs'], ['6–10', 'runs'], ['11+', 'runs']] as const;
  return (
    <div className="flex w-[270px] flex-col gap-2 animate-pop">
      <div className="flex items-center justify-between px-1 text-[12px] text-muted">
        <span>Over 18 · Call it</span>
        <span className="flex items-center gap-1 text-gold"><Trophy size={13} /> +10 exact</span>
      </div>
      {opts.map(([a, b], i) => (
        <div
          key={a}
          className={cn(
            'flex items-center justify-between rounded-xl border px-4 py-3',
            i === 1 ? 'scale-[1.03] border-brand bg-brand/10 shadow-[0_0_24px_-6px_rgb(201_242_107/0.6)]' : 'border-line bg-surface/90',
          )}
        >
          <span className="num text-xl font-bold">{a} <span className="font-sans text-xs font-normal text-muted">{b}</span></span>
          {i === 1 && <span className="grid size-6 place-items-center rounded-full bg-brand text-bg"><Check size={14} strokeWidth={3} /></span>}
        </div>
      ))}
    </div>
  );
}

function FansArt() {
  const msgs = [
    ['Priya M.', 'What a knock! 🔥', false],
    ['Aarav K.', 'That SIX was massive', false],
    ['You', 'Need 18 off 16, we got this', true],
  ] as const;
  return (
    <div className="flex w-[270px] flex-col gap-2.5 animate-pop">
      {msgs.map(([n, t, me], i) => (
        <div key={i} className={cn('flex items-end gap-2', me && 'flex-row-reverse')}>
          <Avatar name={n} size={28} />
          <div className={cn('max-w-[75%] rounded-2xl px-3 py-2 text-[13px]', me ? 'rounded-br-md bg-brand text-bg' : 'rounded-bl-md border border-line bg-surface/90')}>
            {!me && <div className="mb-0.5 text-[11px] font-semibold text-brand">{n}</div>}
            {t}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-2 self-center rounded-full border border-line bg-surface/90 px-3 py-1.5 text-[12px] text-muted">
        <MessageCircle size={14} className="text-brand" /> Join the live chat
      </div>
    </div>
  );
}

const SLIDES: { title: ReactNode; body: string; art: ReactNode }[] = [
  {
    title: <>Experience <span className="text-lime">Cricket</span> in Real-Time</>,
    body: 'Predict match outcomes, follow real-time scores ball-by-ball, and connect with cricket fans worldwide.',
    art: <ScoreArt />,
  },
  {
    title: <>Predict every <span className="text-lime">over</span>, climb the board</>,
    body: 'Call the runs bucket before each over. Nail it for 10 points, land next to it for 3, and rise on the live leaderboard.',
    art: <PredictArt />,
  },
  {
    title: <>Chat with <span className="text-lime">fans</span>, ask anything</>,
    body: 'Join the live fan chat and ask about any player or stat. Every answer comes straight from the ball data.',
    art: <FansArt />,
  },
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const last = i === SLIDES.length - 1;

  const next = () => {
    const el = scroller.current;
    if (!el) return;
    if (last) return onDone();
    el.scrollTo({ left: (i + 1) * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <div className="on-brand relative flex flex-1 flex-col overflow-hidden">
      <Stadium className="opacity-80" />
      <div className="relative flex justify-end px-5" style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}>
        <button onClick={onDone} className="rounded-full px-3 py-1.5 text-sm text-muted hover:text-ink">
          Skip
        </button>
      </div>
      <div
        ref={scroller}
        onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="relative flex flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-roledescription="carousel"
        aria-label="Welcome"
      >
        {SLIDES.map((s, idx) => (
          <section key={idx} aria-roledescription="slide" aria-label={`${idx + 1} of ${SLIDES.length}`} className="flex w-full shrink-0 snap-center flex-col items-center px-7">
            <div className="grid flex-1 place-items-center">{s.art}</div>
            <div className="pb-4 text-center">
              <h2 className="font-heading text-[30px] font-bold leading-[1.1]">{s.title}</h2>
              <p className="mx-auto mt-3 max-w-[30ch] text-[15px] leading-relaxed text-muted">{s.body}</p>
            </div>
          </section>
        ))}
      </div>
      <div className="relative px-6 pb-[calc(var(--safe-bottom)+24px)] pt-2">
        <div className="mb-5 flex justify-center gap-2" role="tablist" aria-label="Progress">
          {SLIDES.map((_, d) => (
            <span key={d} role="tab" aria-selected={d === i} aria-label={`Slide ${d + 1}`} className={cn('h-1.5 rounded-full transition-all duration-300', d === i ? 'w-6 bg-lime' : 'w-1.5 bg-white/30')} />
          ))}
        </div>
        <Button block onClick={next} className="uppercase tracking-wide">{last ? 'Get Started' : 'Continue'} <ArrowRight size={18} /></Button>
      </div>
    </div>
  );
}
