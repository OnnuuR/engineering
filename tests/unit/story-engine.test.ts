import { describe, expect, it } from 'vitest';
import { during, flow, mix, type Shape } from '@/components/story/engine';

describe('canlı anlatımın hesabı', () => {
  it('değer adımdan adıma kayar, sonuncusu sonra da geçerlidir', () => {
    expect(mix([10, 20], 0, 0.3)).toBe(10);
    expect(mix([10, 20], 1, 0)).toBe(10);
    expect(mix([10, 20], 1, 0.5)).toBe(15);
    expect(mix([10, 20], 5, 1)).toBe(20);
  });

  it('öğe adımında belirir, adımı bitince solar; ilk adımın öğesi baştan durur', () => {
    expect(during([0], 0, 0)).toBe(1);
    expect(during([2], 2, 0)).toBe(0);
    expect(during([2], 2, 1)).toBe(1);
    expect(during([2], 3, 1)).toBe(0);
  });

  it('dar kesitte parçacık, kesitin tersinin oranında hızlanır', () => {
    // Yarıçap yarıya iner: alan dörtte bir, hız dört kat.
    const shape: Shape = (x) => ({ y: 0, r: x < 100 ? 20 : 10 });
    const step = 0.01;
    const speedNear = (from: number, to: number) => {
      for (let t = 0; t < 40; t += 0.37) {
        const now = flow(1, 0, 200, shape, t, 40)[0]!;
        const later = flow(1, 0, 200, shape, t + step, 40)[0]!;
        if (now.x > from && later.x < to && later.x > now.x) return (later.x - now.x) / step;
      }
      throw new Error('parçacık bu aralıktan geçmedi');
    };
    expect(speedNear(20, 80)).toBeCloseTo(40, 0);
    expect(speedNear(120, 190)).toBeCloseTo(160, 0);
  });
});
