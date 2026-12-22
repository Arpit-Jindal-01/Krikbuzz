export interface NewsItem { title: string; summary: string; url: string; image: string | null; publishedAt: number; source: string }

const FEED = 'https://feeds.bbci.co.uk/sport/cricket/rss.xml';
const TTL = 20 * 60_000;
const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim();
const tag = (x: string, t: string) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : ''; };

export function parseFeed(xml: string): NewsItem[] {
  const out: NewsItem[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const url = tag(item, 'link');
    const title = tag(item, 'title');
    if (!/^https:\/\//.test(url) || !title) continue;
    const img = item.match(/<media:thumbnail[^>]*url="(https:\/\/[^"]+)"/);
    out.push({ title: title.slice(0, 200), summary: tag(item, 'description').replace(/<[^>]+>/g, '').slice(0, 220), url, image: img ? img[1] : null, publishedAt: Date.parse(tag(item, 'pubDate')) || 0, source: 'BBC Sport' });
  }
  return out.sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 15);
}

/** Headlines only, linked to the publisher; cached so the feed is fetched at most every 20 minutes. */
export class NewsService {
  private cache: { at: number; items: NewsItem[] } | null = null;
  constructor(private readonly f: typeof fetch = fetch) {}
  async get(): Promise<{ items: NewsItem[]; stale: boolean }> {
    if (this.cache && Date.now() - this.cache.at < TTL) return { items: this.cache.items, stale: false };
    try {
      const res = await this.f(FEED, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'KrikbuzzLive/1.0' } });
      if (!res.ok) throw new Error(String(res.status));
      const items = parseFeed(await res.text());
      if (items.length) this.cache = { at: Date.now(), items };
    } catch {
      return { items: this.cache?.items ?? [], stale: true };
    }
    return { items: this.cache?.items ?? [], stale: false };
  }
}
