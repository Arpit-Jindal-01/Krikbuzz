import { useEffect, useState } from 'react';
import { Auth } from './screens/Auth';
import { Kit } from './screens/Kit';
import { Onboarding } from './screens/Onboarding';
import { Shell } from './screens/Shell';
import { Splash } from './screens/Splash';
import { ToastHost } from './components/ui/Feedback';
import { useAuth } from './store/auth';
import { hasSeenOnboarding, markOnboarded } from './store/ui';

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="stage">
      <div className="frame">
        {children}
        <div id="frame-overlay" className="pointer-events-none absolute inset-0 z-50" />
      </div>
    </div>
  );
}

const MIN_SPLASH_MS = 1800;

export function App() {
  const status = useAuth((s) => s.status);
  const init = useAuth((s) => s.init);
  const [minElapsed, setMinElapsed] = useState(false);
  const [onboarded, setOnboarded] = useState(hasSeenOnboarding());
  const [hash, setHash] = useState(location.hash);

  useEffect(() => {
    void init();
    const t = setTimeout(() => setMinElapsed(true), MIN_SPLASH_MS);
    const onHash = () => setHash(location.hash);
    window.addEventListener('hashchange', onHash);
    return () => {
      clearTimeout(t);
      window.removeEventListener('hashchange', onHash);
    };
  }, [init]);

  if (hash === '#kit') {
    return (
      <Frame>
        <Kit />
        <ToastHost />
      </Frame>
    );
  }

  const ready = status !== 'unknown';
  let screen: React.ReactNode;
  if (!ready || !minElapsed) screen = <Splash ready={ready} />;
  else if (status === 'authed' || status === 'guest') screen = <Shell />;
  else if (!onboarded)
    screen = (
      <Onboarding
        onDone={() => {
          markOnboarded();
          setOnboarded(true);
        }}
      />
    );
  else screen = <Auth />;

  return (
    <Frame>
      {screen}
      {status !== 'authed' && status !== 'guest' && <ToastHost />}
    </Frame>
  );
}
