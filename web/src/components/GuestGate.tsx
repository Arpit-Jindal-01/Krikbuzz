import { LogIn, Trophy } from 'lucide-react';
import { Button } from './ui/Button';
import { Sheet } from './ui/Feedback';
import { TopBar } from './ui/Nav';
import { useAuth } from '../store/auth';
import { useNav } from '../store/ui';

/** Opens when a guest tries something that needs an account. Reading scores never needs one. */
export function SignInPrompt() {
  const prompt = useAuth((s) => s.prompt);
  const dismiss = useAuth((s) => s.dismissPrompt);
  const leave = useAuth((s) => s.leaveGuest);
  return (
    <Sheet open={!!prompt} onClose={dismiss} title="Join the game">
      <p className="mb-4 text-[14px] leading-snug text-muted">{prompt}</p>
      <div className="flex flex-col gap-2.5">
        <Button block icon={<LogIn size={16} />} onClick={leave}>Sign in or create account</Button>
        <Button block variant="secondary" onClick={dismiss}>Keep watching</Button>
      </div>
    </Sheet>
  );
}

/** Stands in for account-only screens (profile, notifications) while browsing as a guest. */
export function GuestScreen({ title }: { title: string }) {
  const pop = useNav((n) => n.pop);
  const leave = useAuth((s) => s.leaveGuest);
  return (
    <>
      <TopBar title={title} onBack={pop} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
        <div className="grid size-16 place-items-center rounded-full bg-brand/10 text-brand"><Trophy size={28} /></div>
        <h2 className="font-heading text-xl font-bold">You are watching as a guest</h2>
        <p className="text-[14px] leading-snug text-muted">Scores, scorecards and commentary are open to everyone. Create a free account to predict overs, chat with fans and climb the leaderboard.</p>
        <Button className="mt-2" icon={<LogIn size={16} />} onClick={leave}>Sign in or create account</Button>
      </div>
    </>
  );
}
