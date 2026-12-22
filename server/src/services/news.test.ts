import { describe, expect, it } from 'vitest';
import { NewsService, parseFeed } from './news.js';

const XML = `<rss><channel>
<item><title><![CDATA[Older story]]></title><description><![CDATA[Older <b>text</b>]]></description><link>https://www.bbc.com/sport/cricket/1</link><pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate></item>
<item><title>Newer &amp; better</title><description>Summary</description><link>https://www.bbc.com/sport/cricket/2</link><pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate><media:thumbnail width="240" url="https://ichef.bbci.co.uk/x.jpg"/></item>
<item><title>Bad link</title><link>javascript:alert(1)</link></item>
</channel></rss>`;

describe('news', () => {
  it('parses, sorts newest first and drops non-https links', () => {
    const items = parseFeed(XML);
    expect(items.map((i) => i.title)).toEqual(['Newer & better', 'Older story']);
    expect(items[0].image).toBe('https://ichef.bbci.co.uk/x.jpg');
    expect(items[1].summary).toBe('Older text');
  });
  it('caches and survives a failing feed', async () => {
    let calls = 0;
    const svc = new NewsService((async () => { calls++; return calls === 1 ? new Response(XML) : new Response('x', { status: 500 }); }) as typeof fetch);
    expect((await svc.get()).items).toHaveLength(2);
    expect((await svc.get()).items).toHaveLength(2);
    expect(calls).toBe(1);
  });
  it('returns an empty list when the feed is down and nothing is cached', async () => {
    const svc = new NewsService((async () => { throw new Error('down'); }) as typeof fetch);
    expect(await svc.get()).toEqual({ items: [], stale: true });
  });
});
