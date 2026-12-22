import { Award, Check, Lock, LogOut, Pencil, Settings as Cog } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Cricket';
import { Input } from '../../components/ui/Fields';
import { ErrorState, Skeleton } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { Card, SectionTitle } from '../../components/ui/Surface';
import { api, ApiError } from '../../lib/api';
import { ago } from '../../lib/time';
import { validateName } from '../../lib/validate';
import { useAuth } from '../../store/auth';
import { useStats } from '../../store/stats';
import { useNav, useToasts } from '../../store/ui';

export function ProfileScreen() {
  const { user, setUser, logout } = useAuth();
  const { stats, loading, error, load } = useStats();
  const { pop, push } = useNav();
  const toast = useToasts((s) => s.show);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name ?? '');
  const [err, setErr] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  useEffect(() => { void load(); }, [load]);
  if (!user) return null;

  const save = async () => {
    const e = validateName(name);
    setErr(e ?? undefined);
    if (e) return;
    setSaving(true);
    try {
      const r = await api<{ user: typeof user }>('/api/me', { method: 'PATCH', body: { name: name.trim() } });
      setUser(r.user);
      setEditing(false);
      toast('Name updated', 'success');
    } catch (x) {
      setErr((x as ApiError).message);
    } finally {
      setSaving(false);
    }
  };

  const tiles: [string, string | number][] = stats
    ? [['Points', stats.points], ['Rank', stats.rank ? `#${stats.rank}` : '–'], ['Accuracy', stats.scored ? `${stats.accuracy}%` : '–'], ['Matches', stats.matches]]
    : [];

  return (
    <>
      <TopBar title="Profile" onBack={pop} right={<button onClick={() => push('settings')} aria-label="Settings" className="grid size-10 place-items-center rounded-full text-white hover:bg-white/15 active:scale-95"><Cog size={20} /></button>} />
      <div className="scroll-y flex-1 space-y-5 px-4 pb-8 pt-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <Avatar name={user.name} size={84} />
          {editing ? (
            <div className="w-full max-w-xs text-left">
              <Input label="Display name" value={name} onChange={(e) => setName(e.target.value)} error={err} autoFocus />
              <div className="mt-3 flex gap-2">
                <Button block loading={saving} onClick={save} icon={<Check size={16} />}>Save</Button>
                <Button block variant="secondary" onClick={() => { setEditing(false); setName(user.name); setErr(undefined); }}>Cancel</Button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <h2 className="font-heading text-[22px] font-bold">{user.name}</h2>
                <button onClick={() => setEditing(true)} aria-label="Edit name" className="grid size-8 place-items-center rounded-full bg-elevated text-muted active:scale-90"><Pencil size={14} /></button>
              </div>
              <div className="text-[13px] text-muted">{user.email}</div>
              {user.role === 'admin' && <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-brand">Admin</span>}
            </>
          )}
        </div>

        {error && !stats ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : loading && !stats ? (
          <Skeleton className="h-40 w-full" />
        ) : stats && (
          <>
            <div className="grid grid-cols-4 gap-2">
              {tiles.map(([k, v]) => (
                <Card key={k} className="px-1 py-3 text-center">
                  <div className="font-mono text-[18px] font-bold text-brand">{v}</div>
                  <div className="text-[10px] text-muted">{k}</div>
                </Card>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-[12px] text-muted">
              <span><b className="text-ink">{stats.exact}</b> exact</span>
              <span><b className="text-ink">{stats.adjacent}</b> adjacent</span>
              <span>best streak <b className="text-ink">{stats.bestStreak}</b></span>
            </div>

            <div>
              <SectionTitle>Achievements</SectionTitle>
              <div className="grid grid-cols-2 gap-2.5">
                {stats.achievements.map((a) => (
                  <Card key={a.id} tone={a.unlocked ? 'brand' : 'elevated'} className={a.unlocked ? 'p-3' : 'p-3 opacity-70'}>
                    <div className="flex items-center gap-2">
                      <span className={`grid size-8 place-items-center rounded-full ${a.unlocked ? 'bg-brand text-on-brand' : 'bg-surface2 text-muted'}`}>{a.unlocked ? <Award size={16} /> : <Lock size={14} />}</span>
                      <span className="text-[13px] font-semibold leading-tight">{a.title}</span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-muted">{a.description}</p>
                  </Card>
                ))}
              </div>
            </div>

            <div>
              <SectionTitle>Recent predictions</SectionTitle>
              {stats.history.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[rgb(255_255_255/0.14)] p-4 text-center text-sm text-muted">No scored predictions yet. Call an over in the Prediction Arena.</p>
              ) : (
                <Card className="divide-y divide-line">
                  {stats.history.map((h, i) => (
                    <div key={i} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-medium">Over {h.over + 1} · picked {h.bucket.replace('-', '–')}</div>
                        <div className="text-[11px] text-muted">Innings {h.innings} · {ago(h.at)}</div>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 font-mono text-[13px] font-bold ${h.points >= 10 ? 'bg-success/15 text-success' : h.points > 0 ? 'bg-brand/10 text-brand' : 'bg-elevated text-muted'}`}>{h.points > 0 ? `+${h.points}` : '0'}</span>
                    </div>
                  ))}
                </Card>
              )}
            </div>
          </>
        )}

        <Button variant="secondary" block icon={<LogOut size={16} />} onClick={logout}>Log out</Button>
      </div>
    </>
  );
}
