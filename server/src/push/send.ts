import webpush from 'web-push';
import { log } from '../log';
import type { PushKeys, PushStore } from './store';

/** What the service worker shows (public/sw.js): `url` opens on click, `tag` replaces an older one of the same kind. */
export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  /** https: or mailto: contact sent to the push services (Apple rejects localhost). */
  subject: string;
}

/** Sends one encrypted message; resolves with the push service status, rejects with `statusCode` on an HTTP error. */
export type PushSender = (sub: { endpoint: string; keys: PushKeys }, payload: string, options: { TTL: number; urgency: 'normal'; topic: string }) => Promise<{ statusCode: number }>;

export const webPushSender = (vapid: VapidConfig): PushSender => (sub, payload, options) =>
  webpush.sendNotification(sub, payload, { ...options, timeout: 5000, vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey } });

/** Kept by the push service while the device is off: past this the message is dropped (a later check sends again). */
export const PUSH_TTL_SECONDS = 12 * 60 * 60;

export interface SendResult {
  sent: number;
  /** Subscriptions the push service no longer knows (404 / 410), deleted. */
  removed: number;
  failed: number;
}

/** A Topic header: up to 32 URL-safe base64 characters. */
const topicOf = (tag: string) => tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'tinex';

/** Sends `msg` to every device of `uid`. Gone subscriptions are deleted; other failures are logged and counted. */
export async function sendToUser(store: PushStore, send: PushSender, uid: string, msg: PushMessage, now = new Date()): Promise<SendResult> {
  const subs = await store.list(uid);
  const payload = JSON.stringify(msg);
  const result: SendResult = { sent: 0, removed: 0, failed: 0 };
  await Promise.all(
    subs.map(async (s) => {
      try {
        await send({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: PUSH_TTL_SECONDS, urgency: 'normal', topic: topicOf(msg.tag) });
        result.sent++;
        await store.markSent(s.id, now).catch(() => undefined);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          result.removed++;
          await store.drop(s.id);
          log('info', 'push subscription gone', { status });
        } else {
          result.failed++;
          log('warn', 'push failed', { status: status ?? null, error: (err as Error).message });
        }
      }
    }),
  );
  return result;
}
