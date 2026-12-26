import { describe, expect, it } from 'vitest';
import { pace, scatter, swap } from '@/components/story/kit/timing';

describe('canlı anlatımın zamanlaması', () => {
  it('eski öğe söner, yenisi ondan sonra belirir; iki adımda da duran öğe hiç solmaz', () => {
    expect([swap([0], 0, 0), swap([1], 0, 1)]).toEqual([1, 0]);
    expect([swap([1], 2, 0), swap([2], 2, 0), swap([1], 2, 1), swap([2], 2, 1)]).toEqual([1, 0, 0, 1]);
    for (let k = 0; k <= 1; k += 0.01) {
      expect(Math.min(swap([1], 2, k), swap([2], 2, k)), String(k)).toBeLessThan(0.01);
      expect(swap([1, 2], 2, k)).toBe(1);
    }
  });

  it('adımla değişen hızda yol sıçramaz, geçişten sonra yeni hızla uzar', () => {
    const at = (s: number) => pace([1, 3], 1, 10 + s, s);
    expect(at(0)).toBe(10);
    expect(at(0.001) - at(0)).toBeCloseTo(0.001, 5);
    expect(at(5) - at(4)).toBeCloseTo(3, 9);
    // Durağan görünümde t işlemez, s büyüktür: yavaşlayan akışın saati yine de geriye gitmez.
    expect(pace([3, 1], 1, 0, 60)).toBeGreaterThan(0);
  });

  it('bir öğenin iki özelliği birlikte değişmez: aralarındaki fark öğeden öğeye başkadır', () => {
    const pairs = Array.from({ length: 40 }, (_, i) => [scatter(i, 1), scatter(i, 2)] as const);
    for (const value of pairs.flat()) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(new Set(pairs.map(([a, b]) => ((b - a + 1) % 1).toFixed(2))).size).toBeGreaterThan(20);
  });
});
