import { describe, expect, it } from 'vitest';
import { releaseShift } from '@/lib/layout/hold';

describe('bekletilen ada yuvasının bırakılması', () => {
  it('yuva okurun gördüğü alanın üstünde bitiyorsa boy farkı kadar kaydırılır', () => {
    // Yuva 40 px kısaldı (alt kenarı -200'den -240'a), okur 123 px'ten aşağısını görüyor.
    expect(releaseShift(-200, -240, 123)).toBe(-40);
    expect(releaseShift(100, 145, 123)).toBe(45);
  });

  it('kaydırma sabitlemesi farkı kapattıysa (alt kenar yerinde) kaydırılmaz', () => {
    expect(releaseShift(-200, -200, 123)).toBe(0);
    expect(releaseShift(-200, -200.6, 123)).toBe(0);
  });

  it('yuva görünür alanda bitiyorsa kaydırılmaz: okur yuvanın içine ya da üstüne bakıyor', () => {
    expect(releaseShift(400, 600, 123)).toBe(0);
    expect(releaseShift(123.5, 80, 123)).toBe(0);
  });

  it('alt kenar tam okurun üst kenarındaysa yuva üstte sayılır', () => {
    expect(releaseShift(123, 150, 123)).toBe(27);
  });
});
