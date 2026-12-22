import { useNav } from '../store/ui';

/** Six/four/wicket celebrations exist only inside the Live Match Centre's Live view, nowhere else in the app. */
export const useFxAllowed = () => useNav((n) => n.tab === 'live' && !n.stacks.live.length && n.liveSub === 'live');
