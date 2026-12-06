import { connectPath, safeNextPath, signInToConnectPath } from '@/modules/connect/logic';

describe('safeNextPath', () => {
  it('keeps paths of this site with their query', () => {
    expect(safeNextPath('/connect?request=abc')).toBe('/connect?request=abc');
    expect(safeNextPath('/settings')).toBe('/settings');
  });

  it('never leaves the site', () => {
    for (const raw of ['//evil.example', '/\\evil.example', 'https://evil.example/x', 'javascript:alert(1)', '', null, undefined, 'connect']) {
      expect(safeNextPath(raw)).toBe('/');
    }
  });

  it('drops a fragment', () => {
    expect(safeNextPath('/connect?request=a#x')).toBe('/connect?request=a');
  });
});

describe('connect paths', () => {
  it('round-trips the request id through sign-in', () => {
    const id = 'aB-_9xyz';
    expect(connectPath(id)).toBe('/connect?request=aB-_9xyz');
    const next = new URL(signInToConnectPath(id), 'https://x.test').searchParams.get('next');
    expect(safeNextPath(next)).toBe(connectPath(id));
  });
});
