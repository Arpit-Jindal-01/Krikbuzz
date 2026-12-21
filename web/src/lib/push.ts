import { api } from './api';

export type PushState = 'unsupported' | 'unconfigured' | 'denied' | 'off' | 'on';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  // The service worker is only registered in production builds.
  return navigator.serviceWorker.getRegistration().then((r) => r ?? navigator.serviceWorker.ready.catch(() => undefined));
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return 'unsupported';
  let enabled = false;
  try {
    enabled = (await api<{ enabled: boolean }>('/api/push/key')).enabled;
  } catch {
    return 'unconfigured';
  }
  if (!enabled) return 'unconfigured';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enablePush(): Promise<PushState> {
  const { publicKey } = await api<{ enabled: boolean; publicKey: string | null }>('/api/push/key');
  if (!publicKey) return 'unconfigured';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const reg = await registration();
  if (!reg) throw new Error('Offline support is not active yet. Reload the page and try again.');
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource }));
  await api('/api/push/subscribe', { body: sub.toJSON() });
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api('/api/push/unsubscribe', { body: { endpoint: sub.endpoint } }).catch(() => undefined);
    await sub.unsubscribe();
  }
  return 'off';
}
