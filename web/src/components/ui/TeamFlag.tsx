import { useState } from 'react';
import { cn } from '../../lib/cn';

/** A real team's flag or logo from the data provider, falling back to its short code if the image is missing. */
export function TeamFlag({ img, short, size = 32, className }: { img: string | null; short: string; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };
  if (!img || broken) {
    return (
      <span style={style} className={cn('grid shrink-0 place-items-center rounded-full bg-brand/10 text-[10px] font-bold text-brand', className)}>
        {short.slice(0, 3)}
      </span>
    );
  }
  // Whole flag/logo inside the circle: contained, never cropped or stretched.
  return (
    <span style={style} className={cn('grid shrink-0 place-items-center overflow-hidden rounded-full border border-white/20 bg-elevated', className)}>
      <img src={img} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} style={{ maxWidth: '80%', maxHeight: '80%' }} className="rounded-[2px] object-contain" />
    </span>
  );
}
