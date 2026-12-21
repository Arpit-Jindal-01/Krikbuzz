/** Thin wrapper over the Web Speech API. Chrome/Edge/Safari expose it (prefixed); Firefox does not. */
export type SpeechLang = 'en-IN' | 'hi-IN';

interface Rec {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecCtor = new () => Rec;

function ctor(): RecCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = () => typeof window !== 'undefined' && ctor() !== null;

export const speechErrorText = (code: string) =>
  code === 'not-allowed' || code === 'service-not-allowed' ? 'Microphone permission was blocked. Allow it in your browser, or type your question.'
  : code === 'no-speech' ? "I didn't hear anything. Tap the mic and try again."
  : code === 'audio-capture' ? 'No microphone found.'
  : code === 'network' ? 'Speech recognition needs a connection. Type your question instead.'
  : 'Voice input failed. Type your question instead.';

export interface Listener { stop: () => void }

/** Starts one recognition session. `onText` gets live (interim) text and the final text. */
export function listen(
  lang: SpeechLang,
  h: { onText: (text: string, final: boolean) => void; onError: (code: string) => void; onEnd: () => void },
): Listener | null {
  const C = ctor();
  if (!C) return null;
  const r = new C();
  r.lang = lang;
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  r.onresult = (e) => {
    let text = '';
    let final = false;
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript;
      final = e.results[i].isFinal;
    }
    h.onText(text.trim(), final);
  };
  r.onerror = (e) => h.onError(e.error);
  r.onend = h.onEnd;
  try {
    r.start();
  } catch {
    h.onError('start-failed');
    return null;
  }
  return { stop: () => r.stop() };
}
