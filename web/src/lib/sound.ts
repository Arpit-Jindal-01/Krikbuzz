import { useSettings } from '../store/ui';

let ctx: AudioContext | null = null;

function tone(freq: number, start: number, dur: number, gain = 0.06, type: OscillatorType = 'sine') {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.02);
}

export type Cue = 'wicket' | 'six' | 'four' | 'points';

/** Short synthesised cues (no audio files). Respects the Sound setting; silent until the user has interacted (browser rule). */
export function playCue(cue: Cue) {
  if (!useSettings.getState().sound || typeof window === 'undefined') return;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    if (cue === 'wicket') { tone(220, 0, 0.18, 0.07, 'sawtooth'); tone(165, 0.16, 0.28, 0.07, 'sawtooth'); }
    else if (cue === 'six') { tone(523, 0, 0.1); tone(659, 0.09, 0.1); tone(784, 0.18, 0.18); }
    else if (cue === 'four') { tone(523, 0, 0.1); tone(659, 0.09, 0.16); }
    else { tone(880, 0, 0.1, 0.05); tone(1175, 0.09, 0.16, 0.05); }
  } catch {
    /* audio is decoration */
  }
}
