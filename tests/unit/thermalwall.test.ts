import { describe, expect, it } from 'vitest';
import { conduction, convection, solveChain } from '@/lib/physics/thermalwall';
import { WALL_RANGES, parseWallParams, thermalwallSim } from '@/lib/sim/thermalwall.sim';

/**
 * İkinci yol: arayüz sıcaklıkları, her düğümde giren ve çıkan akının eşitliğinden (Gauss-Seidel) bulunur.
 * Kapalı formülün toplam direncini kullanmaz.
 */
function relaxed(inside: number, outside: number, r: readonly number[]): number[] {
  const t = [inside, ...r.slice(1).map(() => 0), outside];
  for (let sweep = 0; sweep < 20_000; sweep++) {
    for (let i = 1; i < r.length; i++) t[i] = (t[i - 1]! / r[i - 1]! + t[i + 1]! / r[i]!) / (1 / r[i - 1]! + 1 / r[i]!);
  }
  return t;
}
const parts = (...r: number[]) => r.map((value, i) => ({ id: String(i), r: value }));

describe('düz duvarın direnç zinciri', () => {
  it('düğüm dengesinin yinelemeli çözümü aynı sıcaklıkları ve her katmanda aynı akıyı verir', () => {
    for (const r of [[0.125, 0.2 / 0.7, 0.04], [0.125, 0.4 / 0.7, 0.05 / 0.035, 0.1], [0.1, 1, 0.1]]) {
      const chain = solveChain(20, -5, parts(...r));
      const found = relaxed(20, -5, r);
      chain.temperatures.forEach((t, i) => expect(t).toBeCloseTo(found[i]!, 8));
      r.forEach((value, i) => {
        const drop = found[i]! - found[i + 1]!;
        expect(drop / value).toBeCloseTo(chain.flux, 7);
        expect(drop / 25).toBeCloseTo(value / chain.total, 8);
      });
      expect(chain.temperatures.at(-1)).toBeCloseTo(-5, 10);
    }
  });

  it('sınırlar: sıcaklıklar eşitse akı sıfır, yer değiştirirse ters; katmanın sırası akıyı değiştirmez', () => {
    expect(solveChain(10, 10, parts(1, 2)).flux).toBe(0);
    expect(solveChain(0, 20, parts(1, 2)).flux).toBeCloseTo(-solveChain(20, 0, parts(1, 2)).flux, 12);
    expect(solveChain(20, 0, parts(2, 1, 3)).flux).toBeCloseTo(solveChain(20, 0, parts(3, 2, 1)).flux, 12);
  });

  it('anlamsız girdiyi reddeder', () => {
    expect(() => conduction(-1, 1)).toThrow(RangeError);
    expect(() => conduction(1, 0)).toThrow(RangeError);
    expect(() => convection(0)).toThrow(RangeError);
    expect(() => solveChain(20, 0, [])).toThrow(RangeError);
  });
});

describe('ısıl direnç tanımı', () => {
  it('aralıklar; normalize adıma oturtur ve bozuk değeri onarır, hesap yolu kırpmaz', () => {
    expect(WALL_RANGES).toEqual({
      brick: { min: 10, max: 40, step: 1 },
      ins: { min: 0, max: 5, step: 0.5 },
      tout: { min: -15, max: 10, step: 1 },
      hout: { min: 10, max: 40, step: 5 },
    });
    expect(thermalwallSim.normalize({ brick: 99, ins: 1.3, tout: -4.6, hout: 'x' }, { hout: 30 })).toEqual({ brick: 40, ins: 1.5, tout: -5, hout: 30 });
    expect(parseWallParams({ brick: 80 }).brick).toBe(80);
    expect(() => parseWallParams({ ins: 'x' })).toThrow(TypeError);
  });

  it('hazır durumların elle hesaplanmış sayıları', () => {
    // [tuğla, yalıtım, dış, h] → [ΣR, q, iç yüzey]; ör. 0,125 + 0,20/0,7 + 0,04 = 0,4507 ve 25/0,4507 = 55,47
    const rows: Array<[number[], number[]]> = [
      [[20, 0, -5, 25], [0.4507, 55.47, 13.07]],
      [[40, 0, -5, 25], [0.7364, 33.95, 15.76]],
      [[20, 1, -5, 25], [0.7364, 33.95, 15.76]],
      [[20, 5, -5, 25], [1.8793, 13.3, 18.34]],
      [[20, 0, -5, 40], [0.4357, 57.38, 12.83]],
      [[20, 5, 5, 25], [1.8793, 7.98, 19.0]],
    ];
    for (const [[brick, ins, tout, hout], [total, flux, surface]] of rows) {
      const q = thermalwallSim.solve({ brick: brick!, ins: ins!, tout: tout!, hout: hout! });
      expect(q.total).toBeCloseTo(total!, 4);
      expect(q.flux).toBeCloseTo(flux!, 2);
      expect(q.surface).toBeCloseTo(surface!, 2);
      expect((q.dIn as number) + (q.dBrick as number) + (q.dIns as number) + (q.dOut as number)).toBeCloseTo(q.dTotal as number, 10);
      expect((q.u as number) * (q.dTotal as number)).toBeCloseTo(q.flux as number, 10);
    }
  });
});
