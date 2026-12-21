import { Bell, MessageCircle, Sparkles, Target, Users } from 'lucide-react';
import { Avatar, RollingNumber } from '../components/ui/Cricket';
import { Card } from '../components/ui/Surface';
import { EmptyState, LiveDot, Skeleton } from '../components/ui/Feedback';
import { TopBar } from '../components/ui/Nav';
import { useAuth } from '../store/auth';
import { useLive } from '../store/live';

export function HomeStub() {
  const user = useAuth((s) => s.user);
  return (
    <>
      <TopBar
        title={<>Hello, {user?.name.split(' ')[0] ?? 'fan'} 👋</>}
        subtitle="Welcome to Krikbuzz Live"
        right={
          <div className="flex items-center gap-2">
            <button aria-label="Notifications" className="grid size-10 place-items-center rounded-full text-ink hover:bg-elevated"><Bell size={20} /></button>
            <Avatar name={user?.name ?? '?'} size={36} />
          </div>
        }
      />
      <div className="scroll-y flex-1 px-4 pb-6">
        <Skeleton className="h-40 w-full" />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
        <p className="mt-6 text-center text-xs text-muted">Home dashboard arrives in block 7</p>
      </div>
    </>
  );
}

/** Interim Live tab: proves the realtime pipeline end to end until block 4 builds the real match centre. */
export function LiveStub() {
  const { lastBall: b, status, viewers } = useLive();
  return (
    <>
      <TopBar title="Live" subtitle="Mumbai Monsoons vs Chennai Cyclones" />
      <div className="scroll-y flex-1 px-4 pb-6">
        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="flex items-center gap-1.5 font-semibold text-lime"><LiveDot /> {status === 'online' ? 'LIVE' : status.toUpperCase()}</span>
            <span>{viewers} watching</span>
          </div>
          {b ? (
            <>
              <div className="mt-3 flex items-baseline gap-2 text-[56px] font-bold">
                <RollingNumber value={b.score.runs} />
                <span className="text-muted">/</span>
                <RollingNumber value={b.score.wkts} />
              </div>
              <div className="num text-sm text-muted">
                {b.score.overs} ov · RR {b.score.rr} · ball #{b.seq}
              </div>
            </>
          ) : (
            <div className="mt-4 space-y-2">
              <Skeleton className="h-14 w-40" />
              <Skeleton className="h-4 w-28" />
            </div>
          )}
        </Card>
        <p className="mt-6 text-center text-xs text-muted">Match centre arrives in block 4</p>
      </div>
    </>
  );
}

export const PredictStub = () => (
  <>
    <TopBar title="Prediction Arena" />
    <EmptyState icon={<Target size={26} />} title="Call the over" body="Prediction cards and the leaderboard arrive in block 5." />
  </>
);
export const FansStub = () => (
  <>
    <TopBar title="Fan Zone" />
    <EmptyState icon={<Users size={26} />} title="Fan chat" body="Live chat with fellow fans arrives in block 6." />
  </>
);
export const AskStub = () => (
  <>
    <TopBar title="Ask the Match" />
    <EmptyState icon={<Sparkles size={26} />} title="Ask the match" body="Grounded answers from the match data arrive in block 6." action={<span className="inline-flex items-center gap-1.5 text-xs text-muted"><MessageCircle size={14} /> Coming up</span>} />
  </>
);
