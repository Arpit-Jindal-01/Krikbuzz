import { useNav } from '../store/ui';

/** Six/four/wicket celebrations play only on the Live tab (its Live view) and the Fan Zone. */
export const useFxAllowed = () =>
  useNav((n) => (n.tab === 'fans' && !n.stacks.fans.length) || (n.tab === 'live' && !n.stacks.live.length && n.liveSub === 'live'));
