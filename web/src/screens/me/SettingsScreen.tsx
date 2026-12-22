import { ChevronRight, HelpCircle, LogOut, Pause, Play, RotateCcw, ShieldCheck, SkipForward, User, Zap } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '../../components/ui/Button';
import { Toggle } from '../../components/ui/Fields';
import { Sheet } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { Card, Chip, SectionTitle } from '../../components/ui/Surface';
import { api, ApiError } from '../../lib/api';
import { disablePush, enablePush, pushState, type PushState } from '../../lib/push';
import { useAuth } from '../../store/auth';
import { useMatch } from '../../store/match';
import { useNav, useSettings, useToasts, type Lang } from '../../store/ui';

function Row({ title, sub, children, onClick }: { title: string; sub?: string; children?: ReactNode; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium">{title}</span>
        {sub && <span className="block text-[12px] text-muted">{sub}</span>}
      </span>
      {children ?? (onClick && <ChevronRight size={18} className="text-muted" />)}
    </Tag>
  );
}

const LANGS: { id: Lang; label: string }[] = [{ id: 'en', label: 'English' }, { id: 'hi', label: 'हिंदी' }, { id: 'hinglish', label: 'Hinglish' }];

function AdminPanel({ matchId }: { matchId: string }) {
  const toast = useToasts((s) => s.show);
  const [busy, setBusy] = useState<string | null>(null);
  const [info, setInfo] = useState<{ status?: string } | null>(null);
  const run = async (key: string, body: object, ok: string) => {
    setBusy(key);
    try {
      const r = await api<{ engine?: { status?: string } }>(`/api/matches/${matchId}/simulate`, { body });
      setInfo(r.engine ?? null);
      toast(ok, 'success');
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy(null);
    }
  };
  const B = ({ k, icon, label, body, ok }: { k: string; icon: ReactNode; label: string; body: object; ok: string }) => (
    <Button variant="secondary" size="sm" loading={busy === k} disabled={!!busy && busy !== k} icon={icon} onClick={() => void run(k, body, ok)}>{label}</Button>
  );
  return (
    <div>
      <SectionTitle>Admin · simulator</SectionTitle>
      <Card className="space-y-3 p-4">
        <p className="text-[12px] text-muted">Controls the demo match. Only admins can see this.{info?.status ? ` Engine: ${info.status}.` : ''}</p>
        <div className="grid grid-cols-2 gap-2">
          <B k="start" icon={<Play size={15} />} label="Start" body={{ action: 'start' }} ok="Simulator running" />
          <B k="pause" icon={<Pause size={15} />} label="Pause" body={{ action: 'pause' }} ok="Simulator paused" />
          <B k="skip" icon={<SkipForward size={15} />} label="Skip 10 balls" body={{ balls: 10 }} ok="Skipped 10 balls" />
          <B k="wicket" icon={<Zap size={15} />} label="Force wicket" body={{ force: 'wicket' }} ok="Next ball is a wicket" />
          <B k="reset" icon={<RotateCcw size={15} />} label="Reset match" body={{ action: 'reset' }} ok="Match reset" />
        </div>
      </Card>
    </div>
  );
}

const PUSH_SUB: Record<PushState, string> = {
  unsupported: 'Not supported in this browser. Install the app to your home screen on iPhone.',
  unconfigured: 'Not set up on this server yet',
  denied: 'Blocked in your browser settings',
  off: 'Get a notification on your phone when a wicket falls, even with the app closed',
  on: 'On. You will be notified of wickets even when the app is closed',
};

function PushRow() {
  const [state, setState] = useState<PushState | 'busy'>('busy');
  const toast = useToasts((t) => t.show);
  useEffect(() => { void pushState().then(setState); }, []);
  const flip = async (on: boolean) => {
    if (!useAuth.getState().requireAuth('Sign in to get wicket alerts on this device.')) return;
    setState('busy');
    try {
      setState(on ? await enablePush() : await disablePush());
    } catch (e) {
      toast((e as Error).message || 'Could not change notifications', 'error');
      setState(await pushState());
    }
  };
  const shown = state === 'busy' ? 'off' : state;
  return (
    <Row title="Push alerts" sub={PUSH_SUB[shown]}>
      <Toggle label="Push alerts" checked={state === 'on'} disabled={state === 'busy' || !['on', 'off'].includes(state)} onChange={(v) => void flip(v)} />
    </Row>
  );
}

export function SettingsScreen() {
  const s = useSettings();
  const { user, logout, status, leaveGuest } = useAuth();
  const guest = status === 'guest';
  const { pop, push } = useNav();
  const matchId = useMatch((m) => m.matchId) ?? 'demo';
  const [sheet, setSheet] = useState<'privacy' | 'help' | null>(null);

  const toggles: [keyof typeof s, string, string][] = [
    ['notifyWickets', 'Wicket alerts', 'In-app alerts when a wicket falls'],
    ['notifyBoundaries', 'Boundary alerts', 'Fours and sixes'],
    ['notifyPredictions', 'Prediction alerts', 'Results and rank changes'],
    ['sound', 'Sound effects', 'Short cues for wickets, boundaries and points'],
    ['vibration', 'Vibration', 'Haptics on supported phones'],
    ['lite', 'Lite mode', 'No animations or celebrations. Saves battery and data'],
  ];

  return (
    <>
      <TopBar title="Settings" onBack={pop} />
      <div className="scroll-y flex-1 space-y-5 px-4 pb-8 pt-5">
        <div>
          <SectionTitle>Preferences</SectionTitle>
          <Card className="divide-y divide-line">
            {toggles.map(([k, t, sub]) => (
              <Row key={k} title={t} sub={sub}>
                <Toggle label={t} checked={!!s[k]} onChange={(v) => s.set({ [k]: v })} />
              </Row>
            ))}
            <PushRow />
            <div className="px-4 py-3.5">
              <div className="mb-2 text-[14px] font-medium">Commentary language</div>
              <div className="flex gap-2">{LANGS.map((l) => <Chip key={l.id} active={s.lang === l.id} onClick={() => s.set({ lang: l.id })}>{l.label}</Chip>)}</div>
            </div>
          </Card>
        </div>

        <div>
          <SectionTitle>Account</SectionTitle>
          <Card className="divide-y divide-line">
            <Row title={user?.name ?? 'Account'} sub={user?.email} onClick={() => pop()}>
              <User size={18} className="text-muted" />
            </Row>
            {!window.matchMedia('(display-mode: standalone)').matches && /Android/i.test(navigator.userAgent) && !/KrikbuzzApp/.test(navigator.userAgent) && (
              <Row title="Get the Android app" sub="Install Krikbuzz Live as an app (APK)" onClick={() => { window.location.href = '/krikbuzz-live.apk'; }} />
            )}
            <Row title="Privacy" sub="What we store" onClick={() => setSheet('privacy')} />
            <Row title="Help &amp; rules" sub="How scoring and chat work" onClick={() => setSheet('help')} />
          </Card>
        </div>

        {user?.role === 'admin' && <AdminPanel matchId={matchId} />}

        <Button variant="secondary" block icon={<LogOut size={16} />} onClick={guest ? leaveGuest : logout}>{guest ? 'Sign in' : 'Log out'}</Button>
        <p className="text-center text-[11px] text-muted">Krikbuzz Live v1.0 · Fictional teams and players</p>
      </div>

      <Sheet open={sheet === 'privacy'} onClose={() => setSheet(null)} title="Privacy">
        <div className="space-y-3 pb-3 text-[14px] leading-relaxed text-ink/80">
          <p className="flex items-start gap-2"><ShieldCheck size={18} className="mt-0.5 shrink-0 text-brand" /> We store your name, email and a hashed password, plus your predictions and chat messages.</p>
          <p>Your name and chat messages are visible to other fans. Your email is never shown.</p>
          <p>Notifications and settings are kept only on this device.</p>
          <p>Questions you ask about a match are used only to produce your answer.</p>
        </div>
      </Sheet>
      <Sheet open={sheet === 'help'} onClose={() => setSheet(null)} title="Help & rules">
        <div className="space-y-3 pb-3 text-[14px] leading-relaxed text-ink/80">
          <p className="flex items-start gap-2"><HelpCircle size={18} className="mt-0.5 shrink-0 text-brand" /> <span><b>Predictions:</b> pick the runs range (0–5, 6–10, 11+) for the next over before its first ball. Exact range +10 points, neighbouring range +3.</span></p>
          <p><b>Chat:</b> up to 5 messages every 10 seconds. Abusive messages and links are blocked.</p>
          <p><b>Ask the match:</b> answers come from the ball data and always show the balls they are based on.</p>
          <p><b>Lite mode:</b> turns off animations and celebrations.</p>
          <Button variant="secondary" block onClick={() => { setSheet(null); push('notifications'); }}>Open notifications</Button>
        </div>
      </Sheet>
    </>
  );
}
