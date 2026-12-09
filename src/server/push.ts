// Web Push delivery (VAPID). Disabled quietly when the keys aren't configured.
import * as webpush from 'web-push';
import type { PushSubscriptionJSONLike } from '@/shared/protocol';

export interface PushJob {
  subscription: PushSubscriptionJSONLike;
  payload: { title: string; body: string; url: string; tag: string };
}

let configured: boolean | null = null;
function configure() {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  configured = !!(pub && priv);
  if (configured) webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:sheepshead@example.com', pub!, priv!);
  return configured;
}

export async function sendPushes(jobs: PushJob[]) {
  if (!configure()) return;
  await Promise.allSettled(jobs.map((j) =>
    webpush.sendNotification(j.subscription as webpush.PushSubscription, JSON.stringify(j.payload), { TTL: 120, urgency: 'high', topic: j.payload.tag.slice(0, 32) })));
}
