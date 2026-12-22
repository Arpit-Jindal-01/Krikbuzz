import { ArrowDown, Send, Users } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Avatar } from '../../components/ui/Cricket';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { cn } from '../../lib/cn';
import { useAuth } from '../../store/auth';
import { useChat, type ChatMsg, type ReactionKind } from '../../store/chat';
import { useLive } from '../../store/live';

const MAX = 280;
const REACTIONS: { kind: ReactionKind; emoji: string; label: string }[] = [
  { kind: 'fire', emoji: '🔥', label: 'Fire' },
  { kind: 'bolt', emoji: '⚡', label: 'Electric' },
  { kind: 'wow', emoji: '😮', label: 'Wow' },
];

const timeOf = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function Bubble({ m, mine, showName }: { m: ChatMsg; mine: boolean; showName: boolean }) {
  return (
    <div className={cn('flex animate-fade-up items-end gap-2', mine && 'flex-row-reverse')}>
      {!mine && (showName ? <Avatar name={m.name} size={30} /> : <span className="w-[30px] shrink-0" />)}
      <div className={cn('max-w-[78%]', mine && 'items-end')}>
        {!mine && showName && <div className="mb-0.5 ml-1 text-[11px] font-semibold text-muted">{m.name}</div>}
        <div
          className={cn(
            'break-words rounded-2xl px-3.5 py-2 text-[14px] leading-snug',
            mine ? 'rounded-br-md bg-brand text-on-brand' : 'rounded-bl-md border border-line bg-surface',
            m.pending && 'opacity-60',
          )}
        >
          {m.text}
        </div>
        <div className={cn('mt-0.5 px-1 text-[10px] text-muted', mine && 'text-right')}>{m.pending ? 'Sending…' : timeOf(m.ts)}</div>
      </div>
    </div>
  );
}

function Bursts() {
  const { bursts, dropBurst } = useChat();
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 top-0 overflow-hidden" aria-hidden="true">
      {bursts.map((b) => (
        <span
          key={b.id}
          onAnimationEnd={() => dropBurst(b.id)}
          className="absolute bottom-2 animate-[float-up_1.8s_ease-out_forwards] text-2xl"
          style={{ left: `${b.x}%` }}
        >
          {REACTIONS.find((r) => r.kind === b.kind)?.emoji}
        </span>
      ))}
    </div>
  );
}

export function FansScreen() {
  const me = useAuth((s) => s.user);
  const viewers = useLive((s) => s.viewers);
  const { messages, loading, error, sending, unseen, send, load, react, clearUnseen, addUnseen } = useChat();
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const lastLen = useRef(0);

  const toBottom = (smooth = true) => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    clearUnseen();
  };

  useLayoutEffect(() => {
    if (messages.length && lastLen.current === 0) toBottom(false);
  }, [messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const added = messages.length - lastLen.current;
    if (lastLen.current > 0 && added > 0) {
      const last = messages[messages.length - 1];
      if (nearBottom.current || last.userId === me?.id) toBottom();
      else addUnseen();
    }
    lastLen.current = messages.length;
  }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (nearBottom.current && unseen) clearUnseen();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending) return;
    setText('');
    const ok = await send(t, me);
    if (!ok) setText(t); // keep what they wrote
  };

  const trimmed = text.trim().length;
  return (
    <>
      <TopBar
        title="Fan Zone"
        subtitle="Live chat with fellow fans"
        right={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white" aria-label={`${viewers} fans online`}>
            <span className="size-2 rounded-full bg-lime" /> <Users size={14} /> {viewers}
          </span>
        }
      />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={listRef} onScroll={onScroll} className="scroll-y flex flex-1 flex-col gap-2 px-4 pb-3 pt-4" role="log" aria-live="polite" aria-label="Fan chat">
          {loading ? (
            <div className="flex flex-col gap-3">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className={cn('h-12 w-2/3', i % 2 === 1 && 'self-end')} />)}
            </div>
          ) : error && !messages.length ? (
            <ErrorState message={error} onRetry={() => void load()} />
          ) : !messages.length ? (
            <EmptyState icon={<Users size={26} />} title="Be the first to cheer" body="No messages yet. Say hello to the other fans watching this match." />
          ) : (
            messages.map((m, i) => (
              <Bubble key={m.id} m={m} mine={m.userId === me?.id} showName={i === 0 || messages[i - 1].userId !== m.userId} />
            ))
          )}
        </div>

        <Bursts />

        {unseen > 0 && (
          <button
            onClick={() => toBottom()}
            className="absolute bottom-[132px] left-1/2 inline-flex -translate-x-1/2 animate-fade-up items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-semibold text-on-brand shadow-lg active:scale-95"
          >
            <ArrowDown size={14} /> {unseen} new message{unseen === 1 ? '' : 's'}
          </button>
        )}

        <div className="border-t border-line bg-bg/95 px-3 pb-3 pt-2 backdrop-blur">
          <div className="mb-2 flex items-center gap-2" role="group" aria-label="Reactions">
            {REACTIONS.map((r) => (
              <button
                key={r.kind}
                onClick={() => react(r.kind)}
                aria-label={r.label}
                className="grid size-10 place-items-center rounded-full border border-line bg-surface text-xl transition-transform active:scale-90"
              >
                {r.emoji}
              </button>
            ))}
            <span className={cn('ml-auto text-[11px] tabular-nums', trimmed > MAX - 20 ? 'text-wicket' : 'text-muted')}>{trimmed > 200 ? `${trimmed}/${MAX}` : ''}</span>
          </div>
          <form onSubmit={submit} className="flex items-center gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX))}
              placeholder="Cheer, groan, predict…"
              aria-label="Message"
              enterKeyHint="send"
              autoComplete="off"
              className="h-12 min-w-0 flex-1 rounded-full border border-[rgb(255_255_255/0.14)] bg-surface px-4 text-[15px] outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/20"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!trimmed || sending}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-lime to-lime-deep text-[#1a1033] shadow-[0_8px_18px_-8px_rgb(150_220_69/0.9)] transition-transform active:scale-90 disabled:opacity-50 disabled:shadow-none"
            >
              <Send size={20} />
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
