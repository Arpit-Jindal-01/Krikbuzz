import { ExternalLink, Newspaper } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { api } from '../../lib/api';
import { ago } from '../../lib/time';

interface Item { title: string; summary: string; url: string; image: string | null; publishedAt: number; source: string }

/** Cricket headlines from BBC Sport's public feed. Each card links to the publisher. */
export function NewsTab() {
  const [data, setData] = useState<{ items: Item[]; stale: boolean } | null | 'error'>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let off = false;
    api<{ items: Item[]; stale: boolean }>('/api/news').then((r) => !off && setData(r)).catch(() => !off && setData('error'));
    return () => { off = true; };
  }, [n]);
  if (data === null) return <div className="space-y-3 px-4"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  if (data === 'error') return <ErrorState message="Could not load cricket news" onRetry={() => { setData(null); setN((x) => x + 1); }} />;
  if (!data.items.length) return <EmptyState icon={<Newspaper size={24} />} title="No news right now" body="Cricket headlines will appear here when the news feed is reachable." />;
  return (
    <ul className="space-y-3 px-4 pb-6">
      {data.items.map((it) => (
        <li key={it.url}>
          <a href={it.url} target="_blank" rel="noopener noreferrer" className="block active:scale-[0.99]">
            <Card className="flex gap-3 p-3">
              {it.image && <img src={it.image} alt="" loading="lazy" className="h-[76px] w-[104px] shrink-0 rounded-lg object-cover" />}
              <div className="min-w-0 flex-1">
                <h3 className="line-clamp-3 text-[14px] font-semibold leading-snug">{it.title}</h3>
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted">{it.source}{it.publishedAt ? ` · ${ago(it.publishedAt)}` : ''}<ExternalLink size={11} className="ml-auto shrink-0" /></p>
              </div>
            </Card>
          </a>
        </li>
      ))}
      {data.stale && <li className="text-center text-[11px] text-muted">Showing saved headlines. The feed is temporarily unreachable.</li>}
    </ul>
  );
}
