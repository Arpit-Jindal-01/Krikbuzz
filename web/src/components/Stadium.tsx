import { cn } from '../lib/cn';

/** Floodlight rig + beams + drifting specks. Pure CSS/SVG, transform/opacity animations only. */
function Rig({ side }: { side: 'left' | 'right' }) {
  return (
    <div className={cn('absolute top-[8%] w-[34%]', side === 'left' ? 'left-[6%] -rotate-6' : 'right-[6%] rotate-6')}>
      <div className="grid grid-cols-4 gap-1 rounded-lg border border-white/20 bg-[#0a3d2e] p-1.5 shadow-[0_0_40px_rgb(220_240_255/0.35)]">
        {Array.from({ length: 12 }).map((_, i) => (
          <span key={i} className="aspect-square rounded-full bg-[#eaf6ff] shadow-[0_0_8px_#cfe9ff]" />
        ))}
      </div>
      <div
        className="absolute left-1/2 top-full h-[260px] w-[170%] -translate-x-1/2 animate-beam"
        style={{
          background: 'linear-gradient(to bottom, rgb(200 230 255 / 0.28), transparent 85%)',
          clipPath: 'polygon(38% 0, 62% 0, 100% 100%, 0 100%)',
          filter: 'blur(6px)',
        }}
      />
    </div>
  );
}

export function Stadium({ className, specks = true, rigs = true }: { className?: string; specks?: boolean; rigs?: boolean }) {
  return (
    <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      <div className="absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_0%,#22c58f_0%,#0b8f68_38%,#07513b_72%,#04251c_100%)]" />
      {rigs ? (
        <>
          <Rig side="left" />
          <Rig side="right" />
        </>
      ) : (
        <div className="absolute left-1/2 top-[-8%] h-[320px] w-[120%] -translate-x-1/2 animate-beam bg-[radial-gradient(closest-side,rgb(255_255_255/0.16),transparent)]" />
      )}
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-bg to-transparent" />
      {specks &&
        Array.from({ length: 14 }).map((_, i) => (
          <span
            key={i}
            className="absolute size-[3px] animate-twinkle rounded-full bg-brand/70"
            style={{ left: `${(i * 37) % 100}%`, top: `${20 + ((i * 53) % 60)}%`, animationDelay: `${(i % 7) * 0.6}s` }}
          />
        ))}
    </div>
  );
}
