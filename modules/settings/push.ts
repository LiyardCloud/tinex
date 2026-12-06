/**
 * Web push in the browser (TNX-128): what this device can do, the VAPID key format and a short device name.
 * Pure helpers (no window access): the Settings card passes in what it reads from the browser.
 */

/**
 * - `ready`: the browser can subscribe (permission not decided or granted);
 * - `denied`: the person blocked notifications for Tinex in the browser settings;
 * - `ios-tab`: iPhone / iPad in a Safari tab, push works only from the Home Screen app (iOS 16.4+);
 * - `unsupported`: no Push API at all.
 */
export type PushSupport = 'ready' | 'denied' | 'ios-tab' | 'unsupported';

export interface BrowserPush {
  userAgent: string;
  /** `navigator.maxTouchPoints`: iPadOS reports a Mac user agent. */
  maxTouchPoints: number;
  /** Opened from the Home Screen (`display-mode: standalone` or `navigator.standalone`). */
  standalone: boolean;
  hasPushManager: boolean;
  hasServiceWorker: boolean;
  /** `Notification.permission`, or null without the Notification API. */
  permission: NotificationPermission | null;
}

export const isIos = (userAgent: string, maxTouchPoints = 0): boolean =>
  /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

export function pushSupport(b: BrowserPush): PushSupport {
  if (isIos(b.userAgent, b.maxTouchPoints) && !b.standalone) return 'ios-tab';
  if (!b.hasServiceWorker || !b.hasPushManager || b.permission === null) return 'unsupported';
  if (b.permission === 'denied') return 'denied';
  return 'ready';
}

/** The VAPID public key (base64url) as `applicationServerKey`. */
export function vapidKeyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** «iPhone», «iPad», «Android · Chrome», «Mac · Safari», «Windows · Edge»: tells devices apart on the server. */
export function deviceName(userAgent: string, maxTouchPoints = 0): string {
  if (/iPhone|iPod/.test(userAgent)) return 'iPhone';
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'iPad';
  const os = /Android/.test(userAgent) ? 'Android' : /Mac OS X|Macintosh/.test(userAgent) ? 'Mac' : /Windows/.test(userAgent) ? 'Windows' : /Linux/.test(userAgent) ? 'Linux' : 'Device';
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /Firefox\//.test(userAgent) ? 'Firefox' : /Chrome\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : '';
  return browser ? `${os} · ${browser}` : os;
}
