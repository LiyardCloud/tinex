import { isAddKey } from '@/lib/nav';

/** TNX-125: N opens Add whatever the keyboard layout. */
describe('isAddKey', () => {
  it('the N key on the English and Ukrainian layouts, any case', () => {
    expect(isAddKey({ code: 'KeyN', key: 'n' })).toBe(true);
    expect(isAddKey({ code: 'KeyN', key: 'N' })).toBe(true);
    expect(isAddKey({ code: 'KeyN', key: 'т' })).toBe(true);
    expect(isAddKey({ code: 'KeyN', key: 'Т' })).toBe(true);
  });

  it('a layout that puts «n» on another key (Dvorak: KeyL)', () => {
    expect(isAddKey({ code: 'KeyL', key: 'n' })).toBe(true);
  });

  it('other keys', () => {
    expect(isAddKey({ code: 'KeyM', key: 'm' })).toBe(false);
    expect(isAddKey({ code: 'KeyY', key: 'н' })).toBe(false);
  });
});
