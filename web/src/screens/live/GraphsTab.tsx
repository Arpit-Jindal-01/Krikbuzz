import { ChartLine } from 'lucide-react';
import { useMemo } from 'react';
import { EmptyState } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { battingTeamOf, groupOvers } from '../../lib/derive';
import { useMatch } from '../../store/match';

const W = 340, H = 150, PAD = 22;

/** Runs per over (bars) and cumulative score (line), built from the stored balls. */
export function GraphsTab() {
  const { meta, balls } = useMatch();
  const data = useMemo(() => {
    const g = groupOvers(balls);
    return [...new Set(g.map((o) => o.innings))].sort().map((n) => {
      const overs = g.filter((o) => o.innings === n);
      let cum = 0;
      return { n, overs: overs.map((o) => ({ over: o.over + 1, runs: o.runs, wk: o.wickets, cum: (cum += o.runs) })) };
    });
  }, [balls]);
  if (!meta || !data.length) return <EmptyState icon={<ChartLine size={24} />} title="No graphs yet" body="Charts appear once the first over is complete." />;
  const maxOvers = meta.config.maxOvers;
  const maxRuns = Math.max(12, ...data.flatMap((d) => d.overs.map((o) => o.runs)));
  const maxCum = Math.max(30, ...data.flatMap((d) => d.overs.map((o) => o.cum)));
  const colors = ['#c7f36b', '#f3c969'];
  const x = (over: number) => PAD + ((over - 0.5) / maxOvers) * (W - PAD - 6);
  return (
    <div className="space-y-3 px-4 pb-6">
      <Card className="p-4">
        <div className="mb-2 font-heading text-[14px] font-semibold">Score progression</div>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cumulative runs by over" className="w-full">
          {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={PAD} x2={W - 6} y1={H - 18 - f * (H - 30)} y2={H - 18 - f * (H - 30)} stroke="rgb(255 255 255 / .07)" />)}
          {data.map((d, i) => (
            <polyline key={d.n} fill="none" stroke={colors[i % 2]} strokeWidth="2.5" strokeLinejoin="round" points={[`${x(0.5)},${H - 18}`, ...d.overs.map((o) => `${x(o.over)},${H - 18 - (o.cum / maxCum) * (H - 30)}`)].join(' ')} />
          ))}
          {data.flatMap((d, i) => d.overs.filter((o) => o.wk).map((o) => <circle key={`${d.n}-${o.over}`} cx={x(o.over)} cy={H - 18 - (o.cum / maxCum) * (H - 30)} r="4" fill="#f05b66" stroke="#090e16" strokeWidth="1.5" />).concat([]))}
          <text x={PAD - 4} y={H - 4} fontSize="9" fill="#91a0b1">0</text>
          <text x={W - 8} y={H - 4} fontSize="9" textAnchor="end" fill="#91a0b1">{maxOvers} ov</text>
          <text x={PAD - 4} y={16} fontSize="9" textAnchor="end" fill="#91a0b1">{maxCum}</text>
        </svg>
        <Legend data={data} meta={meta} colors={colors} />
      </Card>
      {data.map((d, i) => (
        <Card key={d.n} className="p-4">
          <div className="mb-2 font-heading text-[14px] font-semibold">Runs per over · {battingTeamOf(meta, d.n).name}</div>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Runs per over, innings ${d.n}`} className="w-full">
            {d.overs.map((o) => {
              const h = (o.runs / maxRuns) * (H - 40);
              const bw = Math.min(22, (W - PAD) / maxOvers - 3);
              return (
                <g key={o.over}>
                  <rect x={x(o.over) - bw / 2} y={H - 18 - h} width={bw} height={Math.max(2, h)} rx="3" fill={o.wk ? '#f05b66' : colors[i % 2]} opacity={o.wk ? 0.9 : 0.85} />
                  <text x={x(o.over)} y={H - 21 - h} fontSize="9" textAnchor="middle" fill="#f5f7fa">{o.runs}</text>
                  <text x={x(o.over)} y={H - 5} fontSize="9" textAnchor="middle" fill="#91a0b1">{o.over}</text>
                </g>
              );
            })}
          </svg>
          <p className="mt-1 text-[11px] text-muted">Red bars are overs with a wicket.</p>
        </Card>
      ))}
    </div>
  );
}

function Legend({ data, meta, colors }: { data: { n: number }[]; meta: NonNullable<ReturnType<typeof useMatch.getState>['meta']>; colors: string[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
      {data.map((d, i) => <span key={d.n} className="inline-flex items-center gap-1.5"><span className="h-1 w-4 rounded" style={{ background: colors[i % 2] }} />{battingTeamOf(meta, d.n).short}</span>)}
      <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-wicket" />Wicket over</span>
    </div>
  );
}
