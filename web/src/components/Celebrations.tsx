import { useEffect, type CSSProperties } from 'react';
import { useFxAllowed } from '../lib/fxScope';
import { useFx, type Fx } from '../store/fx';

const DURATION = { six: 1300, four: 950, wicket: 1400 } as const;

const GRAD = {
  six: 'linear-gradient(100deg,#C7F36B 0%,#F4FFD0 45%,#00E5FF 100%)',
  four: 'linear-gradient(100deg,#35C982 0%,#9BE8B0 50%,#C7F36B 100%)',
  wicket: 'linear-gradient(180deg,#F05B66 0%,#FF9AA2 45%,#8E1B2B 100%)',
} as const;

const GLOW = {
  six: 'drop-shadow(0 0 18px rgb(199 243 107 / .75)) drop-shadow(0 0 36px rgb(0 229 255 / .45))',
  four: 'drop-shadow(0 0 16px rgb(53 201 130 / .7))',
  wicket: 'drop-shadow(0 0 18px rgb(240 91 102 / .8)) drop-shadow(0 0 30px rgb(142 27 43 / .6))',
} as const;

const LABEL = { six: 'SIX!', four: 'FOUR!', wicket: 'WICKET!' } as const;

/** 14 particles in a ring: lime and cyan alternating. */
const PARTICLES = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2;
  const r = 110 + (i % 3) * 28;
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r, c: i % 2 ? '#00E5FF' : '#C7F36B' };
});

function Word({ kind }: { kind: Fx['kind'] }) {
  return (
    <span
      className="fx-pop relative font-heading text-[76px] font-bold leading-none tracking-tight"
      style={{ backgroundImage: GRAD[kind], WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', filter: GLOW[kind], '--fx-ms': `${DURATION[kind]}ms` } as CSSProperties}
    >
      {LABEL[kind]}
    </span>
  );
}

function Effect({ fx }: { fx: Fx }) {
  const next = useFx((s) => s.next);
  useEffect(() => {
    const t = setTimeout(next, DURATION[fx.kind]);
    // Wicket: the whole app gives a short horizontal shake (not just the overlay).
    const root = fx.kind === 'wicket' ? document.getElementById('root') : null;
    root?.classList.add('fx-shake');
    const off = setTimeout(() => root?.classList.remove('fx-shake'), 450);
    return () => {
      clearTimeout(t);
      clearTimeout(off);
      root?.classList.remove('fx-shake');
    };
  }, [fx.id, fx.kind, next]);

  const ms = { '--fx-ms': `${DURATION[fx.kind]}ms` } as CSSProperties;
  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* Dim the surroundings so the event owns the screen (strongest for a wicket). */}
      {/* Event-coloured glow around the whole screen, so every tab shows the moment, not just Live. */}
      <div className={`fx-edge-${fx.kind} absolute inset-0`} style={ms} />
      <div className={`fx-scrim absolute inset-0 ${fx.kind === 'wicket' ? 'bg-[#2a0a12]/65' : 'bg-night/45'}`} style={ms} />

      {fx.kind === 'six' && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="fx-burst absolute size-72 rounded-full" style={{ background: 'radial-gradient(closest-side,rgb(244 255 208 / .95),rgb(199 243 107 / .7) 35%,rgb(0 229 255 / .45) 65%,transparent)' }} />
          {PARTICLES.map((p, i) => (
            <span key={i} className="fx-particle absolute size-2 rounded-full" style={{ background: p.c, '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, animationDelay: '120ms' } as CSSProperties} />
          ))}
          <Word kind="six" />
        </div>
      )}

      {fx.kind === 'four' && (
        <>
          <div className="absolute inset-0 grid place-items-center">
            {PARTICLES.slice(0, 10).map((p, i) => (
              <span key={i} className="fx-particle absolute size-2 rounded-full" style={{ background: i % 2 ? '#9BE8B0' : '#35C982', '--dx': `${p.dx * 0.8}px`, '--dy': `${p.dy * 0.8 - 60}px`, animationDelay: '100ms' } as CSSProperties} />
            ))}
          </div>
          <div className="fx-streak absolute inset-y-0 left-0 w-1/3" style={{ background: 'linear-gradient(90deg,transparent,rgb(53 201 130 / .55),rgb(199 243 107 / .85),transparent)' }} />
          <div className="absolute inset-x-0 top-[38%] grid place-items-center"><Word kind="four" /></div>
        </>
      )}

      {fx.kind === 'wicket' && (
        <>
          <div className="fx-pulse absolute inset-0" style={{ background: 'radial-gradient(120% 80% at 50% 45%,rgb(240 91 102 / .8),rgb(142 27 43 / .55) 60%,transparent)' }} />
          <div className="absolute inset-0 grid place-items-center"><Word kind="wicket" /></div>
        </>
      )}
    </div>
  );
}

/** Decorative only: the score is already on screen before this mounts. */
export function Celebrations() {
  const current = useFx((s) => s.current);
  const allowed = useFxAllowed();
  // Elsewhere the effect is skipped, not queued, so it never replays later on the wrong screen.
  useEffect(() => { if (current && !allowed) useFx.getState().next(); }, [current, allowed]);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
      {current && allowed && <Effect key={current.id} fx={current} />}
    </div>
  );
}
