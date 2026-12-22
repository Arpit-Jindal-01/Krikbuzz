import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.resetModules(); vi.restoreAllMocks(); });

describe('playerRepo', () => {
  it('strips scorecard markers', async () => {
    const { bareName } = await import('./playerRepo');
    expect(bareName('Virat Kohli (c)')).toBe('Virat Kohli');
    expect(bareName('MS Dhoni †')).toBe('MS Dhoni');
  });
  it('batches many lookups into one request and caches the result', async () => {
    const calls: string[] = [];
    vi.doMock('./api', () => ({ api: async (u: string) => { calls.push(u); return { photos: { 'A One': { url: 'u', credit: 'c', license: 'CC', page: 'p', wikidata: 'Q1' }, 'B Two': null } }; } }));
    const { photoFor } = await import('./playerRepo');
    const [a, b, a2] = await Promise.all([photoFor('A One'), photoFor('B Two'), photoFor('A One')]);
    expect(a?.wikidata).toBe('Q1');
    expect(b).toBeNull();
    expect(a2).toBe(a);
    expect(calls).toHaveLength(1);
    await photoFor('A One');
    expect(calls).toHaveLength(1);
  });
});
