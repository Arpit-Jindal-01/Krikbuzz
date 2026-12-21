import { ArrowUp, CircleSlash, ListChecks, Mic, RotateCcw, Sparkles, Square } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Sheet } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { cn } from '../../lib/cn';
import { describeBall } from '../../lib/derive';
import { listen, speechErrorText, speechSupported, type Listener, type SpeechLang } from '../../lib/speech';
import { useSettings } from '../../store/ui';
import { useAsk, type AskItem } from '../../store/ask';
import { useMatch } from '../../store/match';

const CHIPS = [
  "Who's batting?",
  "What's the score?",
  'What was the last wicket?',
  'Who is bowling?',
  'Who is the top scorer?',
  'How is Virat Kohlie doing?',
  'How many extras?',
  'How many fours and sixes?',
  'What does Australia need?',
];

function Thinking() {
  return (
    <div className="flex items-center gap-1.5 px-1 py-1" role="status" aria-label="Thinking">
      {[0, 1, 2].map((i) => (
        <span key={i} className="ai-mesh size-2 animate-pulse rounded-full" style={{ animationDelay: `${i * 160}ms` }} />
      ))}
    </div>
  );
}

function AiBadge() {
  return (
    <span className="mb-1.5 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand">
      <span className="ai-halo grid size-4 place-items-center"><Sparkles size={12} /></span> Krikbuzz AI
    </span>
  );
}

function Card({ it, onReceipts, onRetry }: { it: AskItem; onReceipts: (seqs: number[]) => void; onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="max-w-[85%] self-end animate-fade-up break-words rounded-2xl rounded-br-md bg-brand px-3.5 py-2.5 text-[14px] text-white">{it.question}</div>
      <div
        className={cn(
          'max-w-[92%] animate-fade-up self-start rounded-2xl rounded-bl-md border px-4 py-3',
          it.refused ? 'border-dashed border-[#d9d4ec] bg-elevated' : it.status === 'error' ? 'border-wicket/30 bg-wicket/5' : 'border-line bg-surface shadow-[0_6px_18px_-12px_rgb(31_27_46/0.35)]',
        )}
      >
        {it.status === 'thinking' ? (
          <div className="ai-mesh -m-[13px] rounded-[18px] p-[1.5px]"><div className="rounded-2xl bg-surface px-4 py-3"><Thinking /></div></div>
        ) : it.status === 'error' ? (
          <>
            <p className="text-[14px] text-wicket">{it.error}</p>
            <button onClick={onRetry} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-semibold text-ink ring-1 ring-line active:scale-95">
              <RotateCcw size={13} /> Try again
            </button>
          </>
        ) : it.refused ? (
          <>
            <span className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-muted"><CircleSlash size={12} /> Outside this match</span>
            <p className="text-[14px] leading-snug text-ink/80">{it.answer}</p>
          </>
        ) : (
          <>
            <AiBadge />
            <p className="text-[15px] leading-snug">{it.answer}</p>
            {!!it.receipts?.length && (
              <button onClick={() => onReceipts(it.receipts!)} className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-brand/10 px-3 py-1.5 text-xs font-semibold text-brand active:scale-95">
                <ListChecks size={14} /> Based on {it.receipts.length} ball{it.receipts.length === 1 ? '' : 's'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function AskScreen() {
  const { items, busy, ask, retry, pending, takePending } = useAsk();
  const matchId = useMatch((s) => s.matchId) ?? 'demo';
  const balls = useMatch((s) => s.balls);
  const [text, setText] = useState('');
  const [receipts, setReceipts] = useState<number[] | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Voice input (Web Speech API). Hidden-with-explanation when the browser has no support.
  const uiLang = useSettings((u) => u.lang);
  const [speechLang, setSpeechLang] = useState<SpeechLang>(uiLang === 'hi' ? 'hi-IN' : 'en-IN');
  const [listening, setListening] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);
  const rec = useRef<Listener | null>(null);
  const canSpeak = speechSupported();
  useEffect(() => () => rec.current?.stop(), []);
  const toggleMic = () => {
    if (listening) { rec.current?.stop(); return; }
    setVoiceMsg(null);
    setListening(true);
    let heard = '';
    rec.current = listen(speechLang, {
      onText: (t, final) => { heard = t; setText(t.slice(0, 300)); if (final) { rec.current?.stop(); } },
      onError: (code) => setVoiceMsg(speechErrorText(code)),
      onEnd: () => { setListening(false); if (heard.trim()) void go(heard); },
    });
    if (!rec.current) setListening(false);
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [items]);

  const go = async (q: string) => {
    const t = q.trim();
    if (!t || busy) return;
    setText('');
    await ask(matchId, t);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void go(text);
  };

  // A question queued from another screen (scorecard, live) is sent as soon as the Ask tab is open.
  useEffect(() => {
    if (!pending || busy) return;
    const q = takePending();
    if (q) void go(q);
  }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = (receipts ?? []).map((seq) => ({ seq, b: balls.find((x) => x.seq === seq) }));

  return (
    <>
      <TopBar
        title={<span className="inline-flex items-center gap-2"><Sparkles size={20} className="text-lime" /> Ask the Match</span>}
        subtitle="Answers come straight from the ball data"
      />
      <div className="scroll-y flex flex-1 flex-col gap-4 px-4 pb-3 pt-4">
        {!items.length && (
          <div className="animate-fade-up rounded-2xl border border-line bg-surface p-4">
            <AiBadge />
            <p className="text-[15px] leading-snug">Ask me about this match. I only answer from the live ball-by-ball data, so every answer shows the balls it is based on.</p>
          </div>
        )}
        {items.map((it) => (
          <Card key={it.id} it={it} onReceipts={setReceipts} onRetry={() => void retry(matchId, it.id)} />
        ))}
        <div ref={endRef} />
      </div>

      <div className="border-t border-line bg-bg/95 px-3 pb-3 pt-2 backdrop-blur">
        <div className="no-scrollbar -mx-3 mb-2 flex gap-2 overflow-x-auto px-3" role="group" aria-label="Suggested questions">
          {CHIPS.map((c) => (
            <button
              key={c}
              onClick={() => void go(c)}
              disabled={busy}
              className="shrink-0 rounded-full border border-[#d9d4ec] bg-surface px-3.5 py-2 text-[13px] font-medium text-ink transition-transform active:scale-95 disabled:opacity-50"
            >
              {c}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="flex items-center gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 300))}
            placeholder="Ask about scores, batters, bowlers…"
            aria-label="Your question"
            enterKeyHint="send"
            autoComplete="off"
            className="h-12 min-w-0 flex-1 rounded-full border border-[#d9d4ec] bg-surface px-4 text-[15px] outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
          {canSpeak && (
            <button
              type="button"
              onClick={toggleMic}
              aria-label={listening ? 'Stop listening' : 'Ask by voice'}
              aria-pressed={listening}
              className={cn('relative grid size-12 shrink-0 place-items-center rounded-full border transition-transform active:scale-90', listening ? 'border-wicket bg-wicket/10 text-wicket' : 'border-[#d9d4ec] bg-surface text-brand')}
            >
              {listening && <span className="absolute inset-0 animate-ping rounded-full bg-wicket/20" />}
              {listening ? <Square size={18} fill="currentColor" className="relative" /> : <Mic size={20} />}
            </button>
          )}
          <button
            type="submit"
            aria-label="Ask"
            disabled={!text.trim() || busy}
            className="grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-lime to-lime-deep text-[#1a1033] shadow-[0_8px_18px_-8px_rgb(150_220_69/0.9)] transition-transform active:scale-90 disabled:opacity-50 disabled:shadow-none"
          >
            <ArrowUp size={22} />
          </button>
        </form>
        {canSpeak ? (
          <div className="mt-2 flex items-center justify-between px-1 text-[12px] text-muted" aria-live="polite">
            <span>{listening ? 'Listening… speak your question' : voiceMsg ?? 'Tap the mic to ask by voice'}</span>
            <span role="group" aria-label="Voice language" className="inline-flex overflow-hidden rounded-full border border-[#d9d4ec]">
              {(['en-IN', 'hi-IN'] as const).map((l) => (
                <button key={l} type="button" disabled={listening} onClick={() => setSpeechLang(l)} aria-pressed={speechLang === l}
                  className={cn('px-2.5 py-1 text-[11px] font-semibold', speechLang === l ? 'bg-brand text-white' : 'bg-surface text-muted')}>
                  {l === 'en-IN' ? 'English' : 'हिन्दी'}
                </button>
              ))}
            </span>
          </div>
        ) : (
          <p className="mt-2 px-1 text-[12px] text-muted">Voice input isn't supported in this browser. Type your question instead.</p>
        )}
      </div>

      <Sheet open={!!receipts} onClose={() => setReceipts(null)} title="Balls behind this answer">
        <ul className="flex flex-col gap-2 pb-2">
          {rows.map(({ seq, b }) => (
            <li key={seq} className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[14px]">
              {b ? (
                <>
                  <span className="mr-2 font-mono text-xs font-bold text-brand">{b.over + 1}.{b.ballInOver}</span>
                  {describeBall(b)}
                </>
              ) : (
                <span className="text-muted">Ball #{seq} (from an earlier innings cycle)</span>
              )}
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
