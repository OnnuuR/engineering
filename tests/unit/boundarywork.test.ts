import { describe, expect, it } from 'vitest';
import { V1, isothermPressure, processPath, solveBoundaryWork, type BoundaryWorkInput } from '@/lib/physics/boundarywork';
import { F_RANGE, P1_RANGE, V2_RANGE, boundaryworkSim, parseBoundaryWorkParams, toInput } from '@/lib/sim/boundarywork.sim';
import type { NumberRange } from '@/lib/sim/types';

const steps = ({ min, max, step }: NumberRange) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
const grid: BoundaryWorkInput[] = steps(F_RANGE).flatMap((f) => steps(V2_RANGE).flatMap((v2) => steps(P1_RANGE).map((p1) => ({ f: f / 100, v2, p1 }))));

/** P(V)'nin [a, b] aralığında orta nokta toplamı: modelden bağımsız ikinci yol [kJ]. */
function integrate(pressure: (v: number) => number, a: number, b: number, n = 2000): number {
  const dv = (b - a) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += pressure(a + (i + 0.5) * dv) * dv;
  return sum;
}

describe('sınır işi', () => {
  it('elle hesaplanan durumlar: aynı iki uç arasında 60, 40, 20 kJ; sabit sıcaklıkta 30 ln 3', () => {
    const at = (f: number) => solveBoundaryWork({ p1: 300, v2: 0.3, f });
    // 300 × 0,2 = 60; (300 × 0,1) + (100 × 0,1) = 40; 100 × 0,2 = 20
    expect([at(1).w, at(0.5).w, at(0).w]).toEqual([expect.closeTo(60, 9), expect.closeTo(40, 9), expect.closeTo(20, 9)]);
    expect(at(0).wIso).toBeCloseTo(32.958, 3);
    expect(at(0).p2).toBeCloseTo(100, 9);
    // Üst yoldan gidip alt yoldan dönmek: 200 kPa × 0,2 m³
    expect(at(0).wNet).toBeCloseTo(40, 9);
    expect(solveBoundaryWork({ p1: 400, v2: 0.2, f: 0.5 }).w).toBeCloseTo(30, 9);
  });

  it('bütün ızgarada iki formül de sayısal PdV toplamına eşit; uçlar paydan bağımsız', () => {
    expect(grid).toHaveLength(21 * 16 * 9);
    const wrong = grid.filter((input) => {
      const { p1, v2, f } = input;
      const r = solveBoundaryWork(input);
      const end = (p1 * 0.1) / v2;
      const drop = 0.1 + f * (v2 - 0.1);
      const work = integrate(() => p1, 0.1, drop, 4) + integrate(() => end, drop, v2, 4);
      const [first, second, third, last] = processPath(input);
      return (
        Math.abs(r.w - work) > 1e-9 || Math.abs(r.p2 - end) > 1e-9 || Math.abs(r.vm - drop) > 1e-12 ||
        // Yol iki ucu birleştirir: önce sağa, sonra düşey, sonra yine sağa.
        first[0] !== V1 || first[1] !== p1 || last[0] !== v2 || Math.abs(last[1] - end) > 1e-9 ||
        second[1] !== p1 || second[0] !== third[0] || third[1] !== last[1] || second[0] < first[0] || last[0] < third[0]
      );
    });
    expect(wrong).toEqual([]);
    for (const { p1, v2 } of grid.filter(({ f }) => f === 0))
      expect(Math.abs(solveBoundaryWork({ p1, v2, f: 0 }).wIso - integrate((v) => (p1 * 0.1) / v, 0.1, v2))).toBeLessThan(1e-4);
  });

  it('sabit sıcaklıktaki iş her durumda iki uç yolun arasında; en üst yolun en alt yola oranı V₂/V₁', () => {
    const wrong = grid.filter(({ p1, v2 }) => {
      const low = solveBoundaryWork({ p1, v2, f: 0 });
      return !(low.w < low.wIso && low.wIso < low.wTop) || Math.abs(low.wTop / low.w - v2 / 0.1) > 1e-9;
    });
    expect(wrong).toEqual([]);
    expect(isothermPressure(300, 0.1)).toBe(300);
    expect(isothermPressure(300, 0.3)).toBeCloseTo(solveBoundaryWork({ p1: 300, v2: 0.3, f: 0 }).p2, 9);
  });

  it('iş payla doğrusal artar; net iş üst yol ile bu yolun farkıdır ve üst yolda sıfırdır; aralık 6,7-120 kJ', () => {
    const wrong = grid.filter((input) => {
      const { w, wTop, wNet, p2 } = solveBoundaryWork(input);
      const { p1, v2, f } = input;
      return Math.abs(wNet - (1 - f) * (p1 - p2) * (v2 - 0.1)) > 1e-9 || Math.abs(w + wNet - wTop) > 1e-9 || (f < 1 && !(solveBoundaryWork({ ...input, f: f + 0.05 > 1 ? 1 : f + 0.05 }).w > w));
    });
    expect(wrong).toEqual([]);
    const works = grid.map((input) => solveBoundaryWork(input).w);
    expect(Math.min(...works)).toBeCloseTo(20 / 3, 9);
    expect(Math.max(...works)).toBeCloseTo(120, 9);
  });

  it('gazın sıcaklığı yolda başlangıcın üçte biri ile üç katı arasında kalır; anlamsız girdi hata verir', () => {
    // T/T₁ = PV/(P₁V₁); sayfanın varsayımı bu iki sayıyı yazar.
    const ratios = grid.flatMap((input) => processPath(input).map(([v, p]) => (p * v) / (input.p1 * 0.1)));
    expect(Math.min(...ratios)).toBeCloseTo(1 / 3, 9);
    expect(Math.max(...ratios)).toBeCloseTo(3, 9);
    for (const bad of [{ p1: 0, v2: 0.3, f: 1 }, { p1: 300, v2: 0.1, f: 1 }, { p1: 300, v2: 0.3, f: 1.05 }, { p1: 300, v2: 0.3, f: -0.05 }, { p1: Number.NaN, v2: 0.3, f: 1 }])
      expect(() => solveBoundaryWork(bad)).toThrow(RangeError);
  });
});

describe('sınır işi simülasyon tanımı', () => {
  it('etkileşim yolu aralığa ve adıma oturtur, adım artığı kalmaz; hesap yolu kırpmaz', () => {
    expect(boundaryworkSim.normalize({ f: 33, v2: 0.183, p1: 999 })).toEqual({ f: 35, v2: 0.18, p1: 600 });
    expect(boundaryworkSim.normalize({ v2: Number.NaN }, { f: 40, v2: 0.22, p1: 250 })).toEqual({ f: 40, v2: 0.22, p1: 250 });
    for (let v = 15; v <= 30; v++) expect(boundaryworkSim.normalize({ v2: 0.15 + (v - 15) * 0.01 }).v2).toBe(v / 100);
    expect(parseBoundaryWorkParams({ p1: 700 })).toEqual({ f: 100, v2: 0.3, p1: 700 });
    expect(toInput({ f: 35, v2: 0.2, p1: 400 })).toEqual({ f: 0.35, v2: 0.2, p1: 400 });
    expect(() => boundaryworkSim.solve({ p1: 'yüksek' })).toThrow(TypeError);
  });
});
