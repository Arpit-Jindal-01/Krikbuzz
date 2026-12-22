import { ArrowDown, Loader2, MessageSquareText, Send, WifiOff, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Avatar } from '../../components/ui/Cricket';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback';
import { cn } from '../../lib/cn';
import { useAuth } from '../../store/auth';
import { useChat, type ChatMsg } from '../../store/chat';
import { useLive } from '../../store/live';
import { useNav } from '../../store/ui';
import { Message } from './parts';
import { ActiveFans, MatchContext, ProfileSheet, SectionTitle, Supporters, TeamSheet, TopFans, Topics } from './sections';

const MAX = 280;

function Header() {
  const me = useAuth((s) => s.user);
  const guest = useAuth((s) => s.status === 'guest');
  const leaveGuest = useAuth((s) => s.leaveGuest);
  const viewers = useLive((s) => s.viewers);
  const status = useLive((s) => s.status);
  const push = useNav((n) => n.push);
  const down = status === 'offline' || status === 'reconnecting' || status === 'connecting';
  return (
    <header className="shrink-0 px-4 pb-3" style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-[24px] font-bold leading-none tracking-wide">FAN ZONE</h1>
          <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-lime">The crowd is here</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className={cn('flex items-center gap-1.5 text-[12.5px] font-semibold', down ? 'text-gold' : 'text-ink')} aria-live="polite">
            <span className={cn('size-2 rounded-full', down ? 'bg-gold' : 'animate-pulse-live bg-success')} />
            {down ? (status === 'offline' ? 'OFFLINE' : 'RECONNECTING...') : <><span className="num">{viewers}</span> online</>}
          </span>
          {guest ? (
            <button onClick={leaveGuest} className="h-9 text-[13px] font-bold text-lime active:opacity-60">Sign in</button>
          ) : (
            <button onClick={() => push('profile')} aria-label="Your profile" className="rounded-full active:opacity-60"><Avatar name={me?.name ?? '?'} size={34} /></button>
          )}
        </div>
      </div>
    </header>
  );
}

function Discussion({ onReply, onProfile }: { onReply: (m: ChatMsg) => void; onProfile: (id: string) => void }) {
  const me = useAuth((s) => s.user);
  const { messages, loading, error, topic, hasMore, unseen, load, loadOlder, clearUnseen, addUnseen } = useChat();
  const listRef = useRef<HTMLDivElement>(null);
  const near = useRef(true);
  const lastId = useRef<number | null>(null);
  const [freshId, setFresh] = useState<number | null>(null);
  const [older, setOlder] = useState(false);

  const toBottom = useCallback((smooth = true) => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    clearUnseen();
  }, [clearUnseen]);

  // First paint of a (re)loaded list: jump to the newest without animation.
  useLayoutEffect(() => { if (messages.length && lastId.current === null) toBottom(false); }, [messages.length, toBottom]);

  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last) { lastId.current = null; return; }
    const prev = lastId.current;
    lastId.current = last.id;
    if (prev === null || last.id === prev) return;
    setFresh(last.id);
    if (near.current || last.userId === me?.id) toBottom();
    else addUnseen();
  }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lastId.current = null; }, [topic]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (near.current && unseen) clearUnseen();
  };
  const older_ = async () => {
    const el = listRef.current;
    const h = el?.scrollHeight ?? 0;
    setOlder(true);
    await loadOlder();
    setOlder(false);
    requestAnimationFrame(() => { if (el) el.scrollTop += el.scrollHeight - h; }); // keep the reader where they were
  };

  return (
    <div className="relative">
      <div ref={listRef} onScroll={onScroll} role="log" aria-live="polite" aria-label="Fan discussion" className="scroll-y h-[min(60vh,520px)] overflow-y-auto border-y border-line/70">
        {loading ? (
          <div className="space-y-4 py-4">{[0, 1, 2].map((i) => <div key={i} className="flex gap-2.5"><Skeleton className="size-[34px] shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-1/3" /><Skeleton className="h-10 w-full" /></div></div>)}</div>
        ) : error && !messages.length ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : !messages.length ? (
          <EmptyState icon={<MessageSquareText size={26} />} title={topic ? 'Nothing on this topic yet' : 'The crowd is quiet. Start the conversation!'} body={topic ? 'Clear the filter to see everything fans are saying.' : 'No messages yet. Say hello to the other fans watching this match.'} />
        ) : (
          <>
            {hasMore && <button onClick={() => void older_()} disabled={older} className="mx-auto mt-2 flex h-10 items-center gap-2 text-[12.5px] font-semibold text-lime active:opacity-60">{older ? <Loader2 size={14} className="animate-spin" /> : null}Load earlier messages</button>}
            <ul className="divide-y divide-line/60">
              {messages.map((m) => <Message key={m.id} m={m} mine={m.userId === me?.id} fresh={m.id === freshId} onReply={onReply} onProfile={onProfile} />)}
            </ul>
          </>
        )}
      </div>
      {unseen > 0 && (
        <button onClick={() => toBottom()} className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 animate-fade-up items-center gap-1.5 rounded-full bg-lime px-4 py-2 text-[12px] font-bold text-on-brand shadow-lg active:scale-95">
          <ArrowDown size={14} /> {unseen} new message{unseen === 1 ? '' : 's'}
        </button>
      )}
    </div>
  );
}

function Composer({ replyTo, onCancelReply }: { replyTo: ChatMsg | null; onCancelReply: () => void }) {
  const me = useAuth((s) => s.user);
  const { sending, sendError, send, clearSendError } = useChat();
  const status = useLive((s) => s.status);
  const [text, setText] = useState('');
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const input = useRef<HTMLInputElement>(null);
  const offline = status === 'offline' || status === 'reconnecting';

  useEffect(() => { if (sendError?.retryAfterMs) setWaitUntil(Date.now() + sendError.retryAfterMs); }, [sendError]);
  useEffect(() => { if (waitUntil <= Date.now()) return; const t = setInterval(() => { setNow(Date.now()); if (Date.now() >= waitUntil) clearInterval(t); }, 250); return () => clearInterval(t); }, [waitUntil]);
  useEffect(() => { if (replyTo) input.current?.focus(); }, [replyTo]);

  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000));
  const trimmed = text.trim().length;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || sending || wait > 0 || offline) return;
    clearSendError();
    const ok = await send(t, me, replyTo?.id ?? null);
    if (ok) { setText(''); onCancelReply(); } // on failure the text stays in the box
  };

  return (
    <div className="shrink-0 border-t border-line bg-bg/95 px-4 pb-3 pt-2.5 backdrop-blur">
      {replyTo && (
        <div className="mb-2 flex animate-fade-up items-center gap-2 border-l-2 border-lime pl-3 text-[12px]">
          <span className="min-w-0 flex-1 truncate text-muted">Replying to <b className="text-ink">{replyTo.name}</b>: {replyTo.text}</span>
          <button onClick={onCancelReply} aria-label="Cancel reply" className="grid size-7 place-items-center rounded-full text-muted active:bg-white/10"><X size={15} /></button>
        </div>
      )}
      {offline && <p className="mb-2 flex items-center gap-1.5 text-[12px] text-gold"><WifiOff size={13} />{status === 'offline' ? "You're offline. Check your connection to rejoin the crowd." : 'Reconnecting to the live discussion...'}</p>}
      {sendError && <p role="alert" className="mb-2 text-[12px] text-wicket">{sendError.message}{wait > 0 && ` (${wait}s)`}</p>}
      <form onSubmit={submit} className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            ref={input}
            value={text}
            onChange={(e) => { setText(e.target.value.slice(0, MAX)); if (sendError) clearSendError(); }}
            placeholder={replyTo ? `Reply to ${replyTo.name}...` : 'Share your thoughts with the crowd...'}
            aria-label="Message"
            enterKeyHint="send"
            autoComplete="off"
            maxLength={MAX}
            className="h-12 w-full rounded-full border border-white/15 bg-white/[0.04] pl-4 pr-14 text-[14.5px] outline-none transition-colors placeholder:text-muted/70 focus:border-lime focus:ring-2 focus:ring-lime/20"
          />
          <span className={cn('num pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[10.5px]', trimmed > MAX - 30 ? 'text-wicket' : 'text-muted')} aria-label={`${trimmed} of ${MAX} characters`}>{trimmed}/{MAX}</span>
        </div>
        <button type="submit" aria-label="Send message" disabled={!trimmed || sending || wait > 0 || offline}
          className="grid size-12 shrink-0 place-items-center rounded-full bg-lime text-on-brand transition-transform duration-100 active:scale-90 disabled:opacity-40">
          {sending ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}
        </button>
      </form>
    </div>
  );
}

export function FansScreen() {
  const loadZone = useChat((s) => s.loadZone);
  const topic = useChat((s) => s.topic);
  const messageCount = useChat((s) => s.messages.length);
  const [replyTo, setReplyTo] = useState<ChatMsg | null>(null);
  const [profile, setProfile] = useState<string | null>(null);
  const [teamOpen, setTeamOpen] = useState(false);
  const closeTeam = useCallback(() => setTeamOpen(false), []);
  const visible = useNav((n) => n.tab === 'fans');
  const closeProfile = useCallback(() => setProfile(null), []);

  // Topics, top fans, active fans and supporter counts: refresh while the screen is open and after chat activity.
  useEffect(() => {
    if (!visible) return;
    void loadZone();
    const t = setInterval(() => void loadZone(), 30_000);
    return () => clearInterval(t);
  }, [visible, loadZone]);
  useEffect(() => { if (!visible) return; const t = setTimeout(() => void loadZone(), 1500); return () => clearTimeout(t); }, [messageCount, visible, loadZone]);

  return (
    <>
      <Header />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div className="scroll-y min-h-0 flex-1 px-4 pb-8 pt-1">
          <MatchContext />
          <section aria-label="Trending topics" className="pt-6"><SectionTitle title="Trending topics" /><Topics /></section>
          <section aria-label="Live match discussion" className="mt-6 pt-6">
            <SectionTitle title="Live discussion" sub={topic ? 'Filtered by topic' : 'What the crowd is saying'} />
            <Discussion onReply={setReplyTo} onProfile={setProfile} />
          </section>
          <section aria-label="Supporter identity" className="mt-7"><SectionTitle title="Your colours" /><Supporters onOpen={() => setTeamOpen(true)} /></section>
          <section aria-label="Top fans" className="mt-7 border-t border-line pt-6"><SectionTitle title="Top fans" sub="The voices everyone knows" /><TopFans onProfile={setProfile} /><p className="mt-2 text-[11px] text-muted">Fan points come from chat activity. They are separate from Prediction Arena points.</p></section>
          <section aria-label="Active fans" className="mt-7 border-t border-line pt-6"><SectionTitle title="Active fans" /><ActiveFans onProfile={setProfile} /></section>
        </div>
        <Composer replyTo={replyTo} onCancelReply={() => setReplyTo(null)} />
        {teamOpen && <TeamSheet onClose={closeTeam} />}
        {profile && <ProfileSheet userId={profile} onClose={closeProfile} />}
      </div>
    </>
  );
}
