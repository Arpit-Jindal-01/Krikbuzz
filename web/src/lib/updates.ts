/**
 * A tab left open keeps running the bundle it loaded. When the tab comes back into view, compare the
 * bundle it runs with the one the server now serves, and reload once if a newer build is live.
 */
const bundleOf = (html: string) => html.match(/assets\/index-[A-Za-z0-9_-]+\.js/)?.[0] ?? null;

export function watchForNewVersion() {
  const running = [...document.scripts].map((s) => bundleOf(s.src))[0] ?? null;
  if (!running) return; // dev server: no hashed bundle
  let busy = false;
  const check = async () => {
    if (busy || document.visibilityState !== 'visible') return;
    busy = true;
    try {
      const res = await fetch('/', { cache: 'no-store' });
      const live = res.ok ? bundleOf(await res.text()) : null;
      if (live && live !== running && !sessionStorage.getItem('krik.reloaded:' + live)) {
        sessionStorage.setItem('krik.reloaded:' + live, '1'); // never loop
        location.reload();
      }
    } catch {
      /* offline: keep what we have */
    } finally {
      busy = false;
    }
  };
  document.addEventListener('visibilitychange', () => void check());
  setInterval(() => void check(), 5 * 60_000);
}
