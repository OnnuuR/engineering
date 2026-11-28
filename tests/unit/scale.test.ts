import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, chartScale, positionOf, requiredZoom } from '@/components/sims/venturi/scale';

const T = 52_000; // varsayılan su: p1 = 50 kPa, ½ρv1² = 2 kPa

describe('requiredZoom', () => {
  it('olağan durumda ölçek x1 kalır', () => {
    expect(requiredZoom(T, 2000)).toBe(1);
    expect(requiredZoom(T, 32_000)).toBe(1);
  });

  it('dinamik basınç sığmayınca kademe kademe uzaklaşır', () => {
    expect(requiredZoom(T, 78_000)).toBe(2);
    expect(requiredZoom(T, 200_000)).toBe(4);
    // Karbüratör: toplam 9,6 Pa, boğazda 960 Pa
    expect(requiredZoom(9.6, 960)).toBe(128);
  });

  it('her kademede en büyük dinamik basınç grafiğe sığar', () => {
    for (const dynamic of [1000, 50_000, 73_000, 74_000, 300_000, 5_000_000]) {
      const zoom = requiredZoom(T, dynamic);
      const lowest = positionOf(T - dynamic, chartScale(T, zoom));
      expect(lowest, `dyn=${dynamic} zoom=${zoom}`).toBeLessThanOrEqual(1);
    }
  });

  it('histerezis: eşik civarında gidip gelirken ölçek titremez', () => {
    const limit = 0.94 * 1.5 * T; // x1 kademesinin sınırı
    expect(requiredZoom(T, limit * 1.01, 1)).toBe(2); // sınırı aşınca hemen uzaklaşır
    expect(requiredZoom(T, limit * 0.99, 2)).toBe(2); // az geri dönünce yakınlaşmaz
    expect(requiredZoom(T, limit * 0.85, 2)).toBe(2);
    expect(requiredZoom(T, limit * 0.75, 2)).toBe(1); // belirgin biçimde dönünce yakınlaşır
  });

  it('birden çok kademe birden yakınlaşabilir, gerekenin altına inmez', () => {
    expect(requiredZoom(T, 2000, 64)).toBe(1);
    expect(requiredZoom(T, 200_000, 64)).toBe(4);
  });

  it('uç ve bozuk girdilerde güvenli kalır', () => {
    expect(requiredZoom(T, Number.POSITIVE_INFINITY)).toBe(1);
    expect(requiredZoom(0, 1000)).toBe(1);
    expect(requiredZoom(Number.NaN, 1000)).toBe(1);
    expect(requiredZoom(1, 1e12)).toBe(MAX_ZOOM);
  });
});

describe('chartScale', () => {
  it('toplam basınç üst kenarın biraz altında, sıfır çizgisi grafiğin içinde', () => {
    const scale = chartScale(T, 1);
    expect(positionOf(T, scale)).toBeCloseTo(0.06, 10);
    expect(positionOf(0, scale)).toBeCloseTo(0.06 + 1 / 1.5, 10);
    expect(positionOf(0, scale)).toBeLessThan(1);
  });

  it('uzaklaştıkça aynı basınç farkı daha küçük çizilir (oran korunur)', () => {
    const near = chartScale(T, 1);
    const far = chartScale(T, 4);
    const span = (s: typeof near) => positionOf(0, s) - positionOf(T, s);
    expect(span(near) / span(far)).toBeCloseTo(4, 10);
  });
});
