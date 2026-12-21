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
        <div className="fx-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-lime/45 to-transparent" />
        <div className="absolute inset-x-0 top-1/3 grid place-items-center">
          <span className="fx-text font-heading text-6xl font-bold tracking-tight text-lime drop-shadow-[0_0_24px_rgb(199_243_107/0.7)]">FOUR!</span>
        </div>
      </div>
    );
  }
  const six = fx.kind === 'six';
  return (
    <div className={`absolute inset-0 overflow-hidden ${six ? '' : 'fx-shake'}`}>
      <div className={`fx-flash absolute inset-0 ${six ? 'bg-lime' : 'bg-wicket'}`} />
      <div className="absolute inset-0 grid place-items-center">
        <div className={`fx-ring absolute size-56 rounded-full border-[6px] ${six ? 'border-lime' : 'border-wicket'}`} />
        <span
          className={`fx-text relative font-heading text-7xl font-bold tracking-tight ${six ? 'text-lime drop-shadow-[0_0_30px_rgb(199_243_107/0.8)]' : 'text-wicket drop-shadow-[0_0_30px_rgb(240_91_102/0.8)]'}`}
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
