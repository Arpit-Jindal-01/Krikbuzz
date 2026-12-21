import { useEffect, useState } from 'react';
import { Stadium } from '../components/Stadium';
import { BallMark } from '../components/ui/Logo';

export function Splash({ ready }: { ready: boolean }) {
  const [p, setP] = useState(8);
  useEffect(() => {
    const t = setInterval(() => setP((v) => (v < 88 ? v + 4 : v)), 120);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="on-brand relative grid flex-1 place-items-center overflow-hidden">
      <Stadium />
      <div className="relative flex flex-col items-center">
        <div className="animate-logo">
          <BallMark size={110} className="drop-shadow-[0_0_34px_rgb(255_190_60/0.55)]" />
        </div>
        <h1 className="mt-3 animate-logo font-heading text-[46px] font-bold leading-none tracking-tight [animation-delay:120ms]">KRIKBUZZ</h1>
        <span className="mt-2 animate-logo rounded-md bg-lime px-3 py-[3px] font-heading text-xs font-bold tracking-[0.18em] text-[#1a1033] [animation-delay:240ms]">LIVE</span>
        <p className="mt-5 animate-logo text-[15px] text-muted [animation-delay:420ms]">Every ball. Every moment.</p>
      </div>
      <div className="absolute inset-x-8 bottom-0 pb-[calc(var(--safe-bottom)+28px)]">
        <div className="h-1.5 overflow-hidden rounded-full bg-elevated" role="progressbar" aria-label="Loading" aria-valuenow={ready ? 100 : p}>
          <div className="h-full rounded-full bg-gradient-to-r from-[#ff8a2a] to-lime transition-[width] duration-300 ease-out" style={{ width: `${ready ? 100 : p}%` }} />
        </div>
        <p className="mt-2.5 text-center text-[11px] text-muted">v1.0 · Loading live match data</p>
      </div>
    </div>
  );
}
