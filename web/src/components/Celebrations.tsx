import { useEffect } from 'react';
import { useFx, type Fx } from '../store/fx';

const DURATION = { six: 1300, four: 950, wicket: 1400 } as const;

function Effect({ fx }: { fx: Fx }) {
  const next = useFx((s) => s.next);
  useEffect(() => {
    const t = setTimeout(next, DURATION[fx.kind]);
    return () => clearTimeout(t);
  }, [fx.id, fx.kind, next]);

  if (fx.kind === 'four') {
    return (
      <div className="absolute inset-0 overflow-hidden">
        <div className="fx-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-brand/40 to-transparent" />
        <div className="absolute inset-x-0 top-1/3 grid place-items-center">
          <span className="fx-text font-heading text-6xl font-bold tracking-tight text-brand drop-shadow-[0_4px_18px_rgb(108_63_245/0.6)]">FOUR!</span>
        </div>
      </div>
    );
  }
  const six = fx.kind === 'six';
  return (
    <div className={`absolute inset-0 overflow-hidden ${six ? '' : 'fx-shake'}`}>
      <div className={`fx-flash absolute inset-0 ${six ? 'bg-brand' : 'bg-wicket'}`} />
      <div className="absolute inset-0 grid place-items-center">
        <div className={`fx-ring absolute size-56 rounded-full border-[6px] ${six ? 'border-brand' : 'border-wicket'}`} />
        <span
          className={`fx-text relative font-heading text-7xl font-bold tracking-tight ${six ? 'text-brand drop-shadow-[0_4px_22px_rgb(108_63_245/0.65)]' : 'text-wicket drop-shadow-[0_4px_22px_rgb(229_56_75/0.6)]'}`}
        >
          {six ? 'SIX!' : 'WICKET!'}
        </span>
      </div>
    </div>
  );
}

/** Decorative only: the score is already on screen before this mounts. */
export function Celebrations() {
  const current = useFx((s) => s.current);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
      {current && <Effect key={current.id} fx={current} />}
    </div>
  );
}
