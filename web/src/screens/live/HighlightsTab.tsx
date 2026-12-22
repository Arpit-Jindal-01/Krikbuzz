import { Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import { EmptyState } from '../../components/ui/Feedback';
import { useMatch } from '../../store/match';
import { CommentaryItem, commentText } from './LiveSections';

export const isHighlight = (b: { wicket: unknown; runsBat: number }) => !!b.wicket || b.runsBat === 4 || b.runsBat === 6;

/** Wickets, fours and sixes of this match, straight from the stored balls. */
export function HighlightsTab() {
  const { balls, commentary, lastLiveSeq } = useMatch();
  const items = useMemo(() => balls.filter(isHighlight).reverse(), [balls]);
  const sixes = items.filter((b) => b.runsBat === 6 && !b.wicket).length;
  const fours = items.filter((b) => b.runsBat === 4 && !b.wicket).length;
  const wkts = items.filter((b) => b.wicket).length;
  if (!items.length) return <EmptyState icon={<Sparkles size={24} />} title="No highlights yet" body="Wickets, fours and sixes appear here as they happen." />;
  return (
    <div className="px-4 pb-6">
      <div className="mb-2 flex gap-2 text-[12px]">
        <span className="rounded-full bg-lime px-3 py-1 font-bold text-on-brand">{sixes} six{sixes === 1 ? '' : 'es'}</span>
        <span className="rounded-full bg-[#4da3ff]/20 px-3 py-1 font-bold text-[#7cbcff]">{fours} four{fours === 1 ? '' : 's'}</span>
        <span className="rounded-full bg-wicket/20 px-3 py-1 font-bold text-wicket">{wkts} wicket{wkts === 1 ? '' : 's'}</span>
      </div>
      <ul>{items.map((b) => <CommentaryItem key={b.seq} b={b} text={commentText(b, commentary[b.seq])} fresh={b.seq === lastLiveSeq} />)}</ul>
    </div>
  );
}
