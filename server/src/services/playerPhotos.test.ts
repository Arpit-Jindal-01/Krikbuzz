import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlayerPhotoService } from './playerPhotos.js';
import { createTestDb } from '../test/helpers.js';

let db: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => { db = await createTestDb(); });
afterAll(async () => { await db.close(); });

const resp = (o: unknown) => Promise.resolve(new Response(JSON.stringify(o)));
function stub(opts: { search: unknown[]; claims?: unknown; license?: string }) {
  const calls: string[] = [];
  const f = ((url: string) => {
    calls.push(url);
    if (url.includes('wbsearchentities')) return resp({ search: opts.search });
    if (url.includes('wbgetentities')) return resp({ entities: Object.fromEntries((opts.search as { id: string }[]).map((h) => [h.id, { claims: opts.claims }])) });
    return resp({ query: { pages: { 1: { imageinfo: [{ thumburl: 'https://upload.wikimedia.org/x/240px-a.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:a.jpg', extmetadata: { LicenseShortName: { value: opts.license ?? 'CC BY-SA 4.0' }, Artist: { value: '<a href="#">Jane Doe</a>' } } }] } } } });
  }) as unknown as typeof fetch;
  return { f, calls };
}
const good = { P106: [{ mainsnak: { datavalue: { value: { id: 'Q12299841' } } } }], P31: [{ mainsnak: { datavalue: { value: { id: 'Q5' } } } }], P18: [{ mainsnak: { datavalue: { value: 'a.jpg' } } }] };
const hit = { id: 'Q1', label: 'Test Player', description: 'Indian cricketer (born 1990)' };

describe('PlayerPhotoService', () => {
  it('returns a licensed photo with credit, and caches it', async () => {
    const s = stub({ search: [hit], claims: good });
    const svc = new PlayerPhotoService(db.db, s.f, 0);
    const p = await svc.get('Test Player');
    expect(p).toMatchObject({ url: expect.stringContaining('upload.wikimedia.org'), credit: 'Jane Doe', license: 'CC BY-SA 4.0', wikidata: 'Q1' });
    const n = s.calls.length;
    await svc.get('test player');
    expect(s.calls.length).toBe(n);
  });
  it('refuses ambiguous names, non-cricketers, wrong label and non-open licences', async () => {
    expect(await new PlayerPhotoService(db.db, stub({ search: [hit, { ...hit, id: 'Q2' }], claims: good }).f, 0).get('Dup Name')).toBeNull();
    expect(await new PlayerPhotoService(db.db, stub({ search: [{ ...hit, label: 'Someone Else' }], claims: good }).f, 0).get('Wrong Label')).toBeNull();
    expect(await new PlayerPhotoService(db.db, stub({ search: [hit], claims: { ...good, P106: [] } }).f, 0).get('Not Cricketer')).toBeNull();
    expect(await new PlayerPhotoService(db.db, stub({ search: [hit], claims: good, license: 'All rights reserved' }).f, 0).get('Closed Licence')).toBeNull();
  });
  it('does not cache API-level errors as "no photo"', async () => {
    let n = 0;
    const f = (() => { n++; return resp({ error: { code: 'ratelimited' } }); }) as unknown as typeof fetch;
    const svc = new PlayerPhotoService(db.db, f, 0);
    expect(await svc.get('Err Case')).toBeNull();
    const first = n;
    expect(await svc.get('Err Case')).toBeNull();
    expect(n).toBeGreaterThan(first); // asked again, because nothing was cached
  });
  it('validates names', () => {
    expect(PlayerPhotoService.valid('Virat Kohli')).toBe(true);
    expect(PlayerPhotoService.valid('x; DROP TABLE')).toBe(false);
    expect(PlayerPhotoService.valid('')).toBe(false);
  });
});
