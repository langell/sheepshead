'use client';
// Browser side of turn alerts.

export const PUSH_PREF = 'ss:push';
export const vapidKey = () => process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

export type PushSupport = 'ok' | 'unsupported' | 'needs-install' | 'not-configured';

export function pushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  if (!vapidKey()) return 'not-configured';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  if (ios && !standalone) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return 'ok';
}

function keyBytes(base64: string) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Returns a subscription (asking permission if needed), or null if refused/unavailable. */
export async function getSubscription(ask: boolean): Promise<PushSubscriptionJSON | null> {
  if (pushSupport() !== 'ok') return null;
  if (Notification.permission === 'denied') return null;
  if (Notification.permission !== 'granted') {
    if (!ask) return null;
    if ((await Notification.requestPermission()) !== 'granted') return null;
  }
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  const sub = existing ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey()) });
  return sub.toJSON();
}

export async function sendSubscription(code: string, token: string, subscription: PushSubscriptionJSON | null) {
  await fetch(`/api/rooms/${code}`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-seat-token': token },
    body: JSON.stringify({ kind: 'push', subscription }),
  });
}
