import { isV2Preview } from '@/lib/channel';

describe('isV2Preview', () => {
  it('is on only for the v2 channel', () => {
    expect(isV2Preview('v2')).toBe(true);
    expect(isV2Preview(' V2 ')).toBe(true);
  });

  it('is off without the variable (local, emulators) and on other channels', () => {
    expect(isV2Preview(undefined)).toBe(false);
    expect(isV2Preview('')).toBe(false);
    expect(isV2Preview('v1')).toBe(false);
    expect(isV2Preview('main')).toBe(false);
  });
});
