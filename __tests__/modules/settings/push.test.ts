import { notificationPrefs } from '@/core/models';
import { deviceName, isIos, pushSupport, vapidKeyBytes, type BrowserPush } from '@/modules/settings/push';

/** TNX-128: what this device can do with web push, the VAPID key bytes, the device name, notification prefs. */
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WIN_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const browser = (over: Partial<BrowserPush>): BrowserPush => ({ userAgent: MAC_CHROME, maxTouchPoints: 0, standalone: false, hasPushManager: true, hasServiceWorker: true, permission: 'default', ...over });

describe('pushSupport', () => {
  it('iPhone / iPad in a Safari tab: add to the Home Screen first; from the Home Screen: ready', () => {
    expect(pushSupport(browser({ userAgent: IPHONE, hasPushManager: false, permission: null }))).toBe('ios-tab');
    expect(pushSupport(browser({ userAgent: MAC_SAFARI, maxTouchPoints: 5 }))).toBe('ios-tab');
    expect(pushSupport(browser({ userAgent: IPHONE, standalone: true }))).toBe('ready');
  });

  it('desktop: ready, denied, or no Push API', () => {
    expect(pushSupport(browser({}))).toBe('ready');
    expect(pushSupport(browser({ permission: 'granted' }))).toBe('ready');
    expect(pushSupport(browser({ permission: 'denied' }))).toBe('denied');
    expect(pushSupport(browser({ hasPushManager: false }))).toBe('unsupported');
    expect(pushSupport(browser({ permission: null }))).toBe('unsupported');
    expect(isIos(MAC_SAFARI, 0)).toBe(false);
  });
});

describe('vapidKeyBytes', () => {
  it('base64url without padding → bytes', () => {
    expect([...vapidKeyBytes('AQID_-8')]).toEqual([1, 2, 3, 255, 239]);
    expect(vapidKeyBytes('BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM')).toHaveLength(65);
  });
});

describe('deviceName', () => {
  it('names the device and browser', () => {
    expect(deviceName(IPHONE)).toBe('iPhone');
    expect(deviceName(MAC_SAFARI, 5)).toBe('iPad');
    expect(deviceName(MAC_SAFARI)).toBe('Mac · Safari');
    expect(deviceName(MAC_CHROME)).toBe('Mac · Chrome');
    expect(deviceName(WIN_EDGE)).toBe('Windows · Edge');
    expect(deviceName(ANDROID)).toBe('Android · Chrome');
  });
});

describe('notificationPrefs', () => {
  it('missing or odd values are on; only false turns a kind off', () => {
    expect(notificationPrefs(undefined)).toEqual({ budgets: true, scheduled: true, weekly: true });
    expect(notificationPrefs({ budgets: false, weekly: 'no' })).toEqual({ budgets: false, scheduled: true, weekly: true });
  });
});
