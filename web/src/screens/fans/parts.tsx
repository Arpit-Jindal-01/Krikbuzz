import { CornerDownRight, Flame, MessageCircle, ThumbsUp, Zap } from 'lucide-react';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { Avatar, TeamCrest } from '../../components/ui/Cricket';
import { cn } from '../../lib/cn';
import { ago } from '../../lib/time';
import { useChat, type ChatMsg, type MsgReaction, type SupporterTeam } from '../../store/chat';

/** Small, quiet supporter tag: flag + "INDIA SUPPORTER". */
export function SupporterBadge({ team, className }: { team: SupporterTeam | null; className?: string }) {
  if (!team) return null;
  return (
    <span className={cn('inline-flex max-w-full shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] py-px pl-0.5 pr-1.5 text-[8.5px] font-bold uppercase tracking-wider text-ink/80', className)}>
      <TeamCrest short={team.short} color={team.color} size={12} />
      <span className="truncate">{team.name} supporter</span>
    </span>
  );
}

const REACTS: { kind: MsgReaction; icon: ReactNode; label: string }[] = [
  { kind: 'like', icon: <ThumbsUp size={13} />, label: 'Like' },
  { kind: 'fire', icon: <Flame size={13} />, label: 'Fire' },
  { kind: 'wow', icon: <Zap size={13} />, label: 'Wow' },
];

interface MsgProps {
  m: ChatMsg;
  mine: boolean;
  fresh?: boolean;
  nested?: boolean;
  onReply: (m: ChatMsg) => void;
  onProfile: (userId: string) => void;
}

function MessageImpl({ m, mine, fresh, nested, onReply, onProfile }: MsgProps) {
  const toggle = useChat((s) => s.toggleReaction);
  const replies = useChat((s) => s.replies[m.id]);
  const loadReplies = useChat((s) => s.loadReplies);
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30_000); return () => clearInterval(t); }, []);
  const showThread = () => { setOpen((o) => !o); if (!open && !replies) void loadReplies(m.id); };
  const pending = !!m.pending;

  return (
    <li className={cn('py-3', fresh && 'animate-msg-in', pending && 'opacity-60')}>
      <div className="flex gap-2.5">
        <button onClick={() => onProfile(m.userId)} aria-label={`View ${m.name}'s profile`} className="shrink-0 self-start rounded-full active:scale-95"><Avatar name={m.name} size={nested ? 28 : 34} /></button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <button onClick={() => onProfile(m.userId)} className={cn('truncate text-[13.5px] font-semibold', mine && 'text-lime')}>{m.name}{mine && ' (you)'}</button>
            <SupporterBadge team={m.team} />
            <span className="text-[11px] text-muted">{pending ? 'Sending…' : ago(m.ts)}</span>
          </div>
          <p className="mt-0.5 break-words text-[14px] leading-snug">{m.text}</p>
          {!pending && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {REACTS.map((r) => {
                const on = m.mine.includes(r.kind);
                const n = m.reactions[r.kind];
                return (
                  <button key={r.kind} onClick={() => void toggle(m.id, r.kind)} aria-label={`${r.label}${n ? `, ${n}` : ''}`} aria-pressed={on}
                    className={cn('inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[11.5px] font-semibold transition-all duration-200 active:scale-90', on ? 'border-lime/50 bg-lime/15 text-lime' : 'border-line text-muted')}>
                    {r.icon}{n > 0 && <span className="num">{n}</span>}
                  </button>
                );
              })}
              <button onClick={() => onReply(m)} className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold text-muted active:bg-white/10"><CornerDownRight size={13} />Reply</button>
              {!nested && m.replies > 0 && (
                <button onClick={showThread} aria-expanded={open} className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold text-lime active:bg-white/10"><MessageCircle size={13} />{open ? 'Hide' : m.replies} {open ? 'replies' : m.replies === 1 ? 'reply' : 'replies'}</button>
              )}
            </div>
          )}
          {!nested && open && (
            <ul className="mt-1 animate-fade-up border-l-2 border-lime/25 pl-3">
              {(replies ?? []).map((r) => <Message key={r.id} m={r} mine={false} nested onReply={onReply} onProfile={onProfile} />)}
              {!replies && <li className="py-2 text-[12px] text-muted">Loading replies…</li>}
            </ul>
          )}
        </div>
      </div>
    </li>
  );
}
export const Message = memo(MessageImpl);
