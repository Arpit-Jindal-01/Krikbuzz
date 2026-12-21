import { useState } from 'react';
import { Button } from '../components/ui/Button';
import { Avatar, BallChip, CountdownRing, RollingNumber, TeamCrest } from '../components/ui/Cricket';
import { Checkbox, Input, PasswordInput, Toggle } from '../components/ui/Fields';
import { EmptyState, ErrorState, LiveDot, Sheet, Skeleton } from '../components/ui/Feedback';
import { Logo, LivePill } from '../components/ui/Logo';
import { Card, Chip, SectionTitle } from '../components/ui/Surface';
import { useToasts } from '../store/ui';
import { Inbox } from 'lucide-react';

/** Component reference: open the app at #kit. */
export function Kit() {
  const [n, setN] = useState(184);
  const [on, setOn] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [chip, setChip] = useState(1);
  const [chk, setChk] = useState(false);
  const toast = useToasts((s) => s.show);
  return (
    <div className="scroll-y flex-1 space-y-6 px-4 py-6">
      <Logo />
      <section>
        <SectionTitle>Buttons</SectionTitle>
        <div className="flex flex-wrap gap-2.5">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button loading>Loading</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
        </div>
      </section>
      <section>
        <SectionTitle>Score + balls</SectionTitle>
        <Card className="p-4">
          <div className="flex items-center gap-2"><LivePill /><LiveDot /></div>
          <div className="mt-2 text-5xl font-bold"><RollingNumber value={n} /><span className="text-muted">/4</span></div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[0, 1, 2, 3, 4, 6, 'W', 'Wd', 'Nb', 'Lb'].map((v, i) => <BallChip key={i} value={v as number | 'W'} />)}
          </div>
          <div className="mt-4 flex gap-2">
            <Button size="sm" onClick={() => setN((v) => v + 4)}>+4</Button>
            <Button size="sm" variant="secondary" onClick={() => setN((v) => v + 6)}>+6</Button>
          </div>
        </Card>
      </section>
      <section>
        <SectionTitle>Identity</SectionTitle>
        <div className="flex items-center gap-3">
          <TeamCrest short="IND" color="#1E6BFF" size={48} />
          <TeamCrest short="AUS" color="#F2B705" size={48} />
          <Avatar name="Rahul Sharma" />
          <Avatar name="Priya Menon" />
          <CountdownRing remainingMs={9000} totalMs={15000}>9s</CountdownRing>
        </div>
      </section>
      <section className="space-y-3">
        <SectionTitle>Fields</SectionTitle>
        <Input label="Email" placeholder="you@example.com" />
        <Input label="With error" error="Enter a valid email address" defaultValue="nope" />
        <PasswordInput label="Password" hint="At least 8 characters" />
        <Checkbox checked={chk} onChange={setChk}>I agree to the Terms</Checkbox>
        <div className="flex items-center gap-3"><Toggle checked={on} onChange={setOn} label="Demo toggle" /><span className="text-sm text-muted">Toggle</span></div>
        <div className="flex gap-2">{['All', 'Wickets', 'Boundaries'].map((c, i) => <Chip key={c} active={chip === i} onClick={() => setChip(i)}>{c}</Chip>)}</div>
      </section>
      <section>
        <SectionTitle>Feedback</SectionTitle>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => toast('Prediction locked in', 'success')}>Success toast</Button>
          <Button size="sm" variant="secondary" onClick={() => toast("Message blocked: keep it friendly", 'error')}>Error toast</Button>
          <Button size="sm" variant="secondary" onClick={() => setSheet(true)}>Open sheet</Button>
        </div>
        <div className="mt-4 space-y-2"><Skeleton className="h-16" /><Skeleton className="h-4 w-2/3" /></div>
        <Card className="mt-4"><EmptyState icon={<Inbox size={24} />} title="Nothing here yet" body="Messages will show up as the match goes on." /></Card>
        <Card className="mt-4"><ErrorState message="We couldn't load this. Check your connection." onRetry={() => {}} /></Card>
      </section>
      <Sheet open={sheet} onClose={() => setSheet(false)} title="Example sheet"><p className="text-sm text-muted">Sheets render inside the phone frame and close with Esc or a tap outside.</p></Sheet>
    </div>
  );
}
