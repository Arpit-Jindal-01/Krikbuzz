import { Bell } from 'lucide-react';
import { Avatar } from '../components/ui/Cricket';
import { Skeleton } from '../components/ui/Feedback';
import { TopBar } from '../components/ui/Nav';
import { useAuth } from '../store/auth';

export function HomeStub() {
  const user = useAuth((s) => s.user);
  return (
    <>
      <TopBar
        title={<>Hello, {user?.name.split(' ')[0] ?? 'fan'} 👋</>}
        subtitle="Welcome to Krikbuzz Live"
        right={
          <div className="flex items-center gap-2">
            <button aria-label="Notifications" className="grid size-10 place-items-center rounded-full text-white hover:bg-white/15"><Bell size={20} /></button>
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
