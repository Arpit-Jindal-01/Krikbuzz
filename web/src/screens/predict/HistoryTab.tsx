import { History } from 'lucide-react';
import { EmptyState } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { useAuth } from '../../store/auth';
import { useMatch } from '../../store/match';
import { usePredict } from '../../store/predict';
import { HistoryRow } from './shared';

export function HistoryTab() {
  const mine = usePredict((s) => s.mine);
  const meta = useMatch((s) => s.meta);
  const signedIn = useAuth((s) => !!s.token);
  const name = meta ? `${meta.teams.a.short} vs ${meta.teams.b.short}` : 'Match';
  if (!signedIn) return <EmptyState icon={<History size={24} />} title="Sign in to see your history" body="Your predictions and points are saved to your account." />;
  if (!mine.length) return <EmptyState icon={<History size={24} />} title="No predictions yet" body="Call your first over and it will show up here." />;
  return (
    <div className="px-4 pb-6">
      <Card className="overflow-hidden"><ul className="divide-y divide-line">{mine.map((p) => <HistoryRow key={`${p.cycle}-${p.innings}-${p.over}`} p={p} matchName={name} />)}</ul></Card>
      <p className="mt-3 text-center text-[11px] text-muted">Showing your latest {mine.length} predictions.</p>
    </div>
  );
}
