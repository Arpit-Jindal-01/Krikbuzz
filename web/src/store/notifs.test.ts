import { beforeEach, describe, expect, it } from 'vitest';
import { useNotifs } from './notifs';
import { useSettings } from './ui';

beforeEach(() => {
  useNotifs.setState({ items: [], unread: 0 });
  useSettings.setState({ notifyWickets: true, notifyBoundaries: true, notifyPredictions: true });
});

describe('notifications store', () => {
  it('adds newest first and counts unread', () => {
    const { push } = useNotifs.getState();
    push({ kind: 'wicket', title: 'WICKET!', body: 'a' });
    push({ kind: 'boundary', title: 'SIX!', body: 'b' });
    const s = useNotifs.getState();
    expect(s.items.map((n) => n.title)).toEqual(['SIX!', 'WICKET!']);
    expect(s.unread).toBe(2);
  });

  it('respects the per-kind settings', () => {
    useSettings.setState({ notifyBoundaries: false });
    useNotifs.getState().push({ kind: 'boundary', title: 'FOUR!', body: '' });
    useNotifs.getState().push({ kind: 'rank', title: 'Up', body: '' });
    expect(useNotifs.getState().items.map((n) => n.kind)).toEqual(['rank']);
    useSettings.setState({ notifyPredictions: false });
    useNotifs.getState().push({ kind: 'prediction', title: 'x', body: '' });
    expect(useNotifs.getState().items).toHaveLength(1);
    // match events are not user-toggleable
    useNotifs.getState().push({ kind: 'match', title: 'Innings 2', body: '' });
    expect(useNotifs.getState().items).toHaveLength(2);
  });

  it('marks all read, clears, and caps the list at 100', () => {
    for (let i = 0; i < 120; i++) useNotifs.getState().push({ kind: 'match', title: `n${i}`, body: '' });
    expect(useNotifs.getState().items).toHaveLength(100);
    expect(useNotifs.getState().items[0].title).toBe('n119');
    useNotifs.getState().markAllRead();
    expect(useNotifs.getState().unread).toBe(0);
    expect(useNotifs.getState().items.every((n) => n.read)).toBe(true);
    useNotifs.getState().clear();
    expect(useNotifs.getState().items).toHaveLength(0);
  });
});
