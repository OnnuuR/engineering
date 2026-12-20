import { describe, expect, it } from 'vitest';
import {
  ARC_LENGTH,
  JET_THICKNESS,
  JET_WIDTH,
  irrotationalProfileDrop,
  solveWallJet,
  uniformProfileDrop,
} from '@/lib/physics/walljet';
import { WALLJET_RADIUS_RANGE, WALLJET_SPEED_RANGE, walljetSim } from '@/lib/sim/walljet.sim';
import type { NumberRange } from '@/lib/sim/types';

const grid = ({ min, max, step }: NumberRange) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const SPEEDS = grid(WALLJET_SPEED_RANGE);
const RADII = grid(WALLJET_RADIUS_RANGE);

/** Bağımsız yazılmış sabitler: hava 1,2 kg/m³, su 1000 kg/m³, g 9,81 m/s²; t 5 mm, b 50 mm, L 40 mm. */
const RHO = 1.2;
const T = 0.005;
const B = 0.05;
const L = 0.04;

/** Bağımsız hesap: ince jet farkı [Pa] ve momentumdan kuvvet [mN]. */
const dropOf = (v: number, rMm: number) => (RHO * v * v * T) / (rMm / 1000);
const forceOf = (v: number, rMm: number) => 2 * RHO * v * T * B * v * Math.sin(L / (rMm / 1000) / 2) * 1000;

/** Simpson kuralıyla sayısal integral */
function simpson(f: (x: number) => number, a: number, b: number, n = 2000): number {
  const h = (b - a) / n;
  let sum = f(a) + f(b);
  for (let i = 1; i < n; i++) sum += f(a + i * h) * (i % 2 ? 4 : 2);
  return (sum * h) / 3;
}

describe('eğri levhayı izleyen jet modeli', () => {
  it('sabitler: t 5 mm, b 50 mm, L 40 mm', () => {
    expect([JET_THICKNESS, JET_WIDTH, ARC_LENGTH]).toEqual([T, B, L]);
  });

  it('açılış (V 25, R 100): 37,5 Pa, 74,5 mN, 22,9°', () => {
    const q = walljetSim.solve(walljetSim.defaults());
    expect([q.v, q.r]).toEqual([25, 100]);
    expect(q.deltaP as number).toBeCloseTo(37.5, 9);
    expect(q.force as number).toBeCloseTo(74.5, 1);
    expect(q.force as number).toBeCloseTo(0.375 * Math.sin(0.2) * 1000, 9);
    expect(q.turn as number).toBeCloseTo(22.92, 2);
  });

  it('gösteri sonu (V 25, R 55): 68,18 Pa, 133,38 mN, 41,7°; su sütunu 6,95 mm', () => {
    const q = walljetSim.solve({ v: 25, r: 55 });
    expect(q.deltaP as number).toBeCloseTo(68.18, 2);
    expect(q.force as number).toBeCloseTo(133.38, 2);
    expect(q.turn as number).toBeCloseTo(41.67, 2);
    expect(q.waterMm as number).toBeCloseTo((68.1818 / (1000 * 9.81)) * 1000, 3);
    expect(q.thinRatio as number).toBeCloseTo(5 / 55, 12);
  });

  it('tam ölçek (V 30, R 35): 154,29 Pa, 292,05 mN, 65,5°; ızgaranın en büyüğü', () => {
    const q = walljetSim.solve({ v: 30, r: 35 });
    expect(q.deltaP as number).toBeCloseTo(154.29, 2);
    expect(q.force as number).toBeCloseTo(292.05, 2);
    expect(q.turn as number).toBeCloseTo(65.48, 2);
    for (const v of SPEEDS)
      for (const r of RADII) {
        const s = walljetSim.solve({ v, r });
        expect(s.deltaP as number).toBeLessThanOrEqual(q.deltaP as number);
        expect(s.force as number).toBeLessThanOrEqual(q.force as number);
      }
  });

  it('ızgaranın her durumunda fark ve kuvvet bağımsız hesapla aynı', () => {
    for (const v of SPEEDS)
      for (const r of RADII) {
        const q = walljetSim.solve({ v, r });
        expect(q.deltaP as number, `${v} ${r}`).toBeCloseTo(dropOf(v, r), 9);
        expect(q.deltaPFine as number).toBe(q.deltaP);
        expect(q.force as number, `${v} ${r}`).toBeCloseTo(forceOf(v, r), 9);
        expect(q.turn as number).toBeCloseTo(((L / (r / 1000)) * 180) / Math.PI, 9);
        expect(q.waterMm as number).toBeCloseTo((dropOf(v, r) / (1000 * 9.81)) * 1000, 9);
      }
  });

  it('hız iki katı → fark dört katı; yarıçap iki katı → fark yarısı', () => {
    const a = solveWallJet({ speed: 10, radius: 0.1 }).deltaP;
    expect(solveWallJet({ speed: 20, radius: 0.1 }).deltaP / a).toBeCloseTo(4, 9);
    expect(solveWallJet({ speed: 10, radius: 0.2 }).deltaP / a).toBeCloseTo(0.5, 9);
  });

  it('düzgün hızlı profilin kapalı formülü, ∂p/∂n = ρV²/r bağıntısının jet kalınlığı boyunca sayısal integraline eşittir', () => {
    for (const R of [0.035, 0.06, 0.2]) {
      const numeric = simpson((x) => (RHO * 25 * 25) / x, R, R + T);
      expect(uniformProfileDrop({ speed: 25, radius: R })).toBeCloseTo(numeric, 9);
    }
  });

  it('dönmesiz profilin kapalı formülü, V·r sabitken ρV(r)²/r integraline eşittir (dış kenarda hız V)', () => {
    for (const R of [0.035, 0.1]) {
      const C = 25 * (R + T);
      const numeric = simpson((x) => (RHO * (C / x) ** 2) / x, R, R + T);
      expect(irrotationalProfileDrop({ speed: 25, radius: R })).toBeCloseTo(numeric, 9);
    }
  });

  it('iki uç profil ince jet bağıntısını aralığın her yarıçapında kuşatır; en büyük sapma R 35 mm’de −%6,53 ve +%7,14', () => {
    let worstLow = 0;
    let worstHigh = 0;
    for (const v of [10, 20, 30])
      for (const Rmm of RADII) {
        const input = { speed: v, radius: Rmm / 1000 };
        const thin = solveWallJet(input).deltaP;
        expect(uniformProfileDrop(input)).toBeLessThan(thin);
        expect(irrotationalProfileDrop(input)).toBeGreaterThan(thin);
        worstLow = Math.min(worstLow, uniformProfileDrop(input) / thin - 1);
        worstHigh = Math.max(worstHigh, irrotationalProfileDrop(input) / thin - 1);
      }
    expect(worstLow).toBeCloseTo(7 * Math.log(1 + 1 / 7) - 1, 12);
    expect(worstLow * 100).toBeCloseTo(-6.53, 2);
    expect(worstHigh).toBeCloseTo(1 / 14, 12);
    expect(worstHigh * 100).toBeCloseTo(7.14, 2);
  });

  it('R → ∞: fark ve kuvvet sıfıra gider, iki uç profil ince bağıntıya yaklaşır', () => {
    let previous = Infinity;
    for (const R of [1, 10, 100, 1e4]) {
      const r = solveWallJet({ speed: 30, radius: R });
      expect(r.deltaP).toBeLessThan(previous);
      previous = r.deltaP;
    }
    const far = { speed: 30, radius: 1e4 };
    expect(solveWallJet(far).deltaP).toBeLessThan(1e-3);
    expect(solveWallJet(far).force).toBeLessThan(1e-5);
    expect(uniformProfileDrop(far) / solveWallJet(far).deltaP).toBeCloseTo(1, 6);
    expect(irrotationalProfileDrop(far) / solveWallJet(far).deltaP).toBeCloseTo(1, 6);
  });

  it('kuvvet, yüzeydeki basınç düşüşünün levha boyunca vektörel integraline eşittir (ince jet)', () => {
    for (const R of [0.035, 0.1, 0.2]) {
      const r = solveWallJet({ speed: 25, radius: R });
      // Yay elemanına yüzey normali yönünde Δp·b·R dφ; bileşke yayın ortasındaki normal yönünde, dik bileşen sıfır.
      const along = simpson((phi) => r.deltaP * B * R * Math.cos(phi - r.turn / 2), 0, r.turn);
      const across = simpson((phi) => r.deltaP * B * R * Math.sin(phi - r.turn / 2), 0, r.turn);
      expect(r.force).toBeCloseTo(along, 9);
      expect(Math.abs(across)).toBeLessThan(1e-9);
    }
  });

  it('geçersiz girdi hata verir', () => {
    expect(() => solveWallJet({ speed: 10, radius: 0 })).toThrow(RangeError);
    expect(() => solveWallJet({ speed: -1, radius: 0.1 })).toThrow(RangeError);
    expect(() => uniformProfileDrop({ speed: Number.NaN, radius: 0.1 })).toThrow(RangeError);
  });
});

describe('walljet simülasyon tanımı', () => {
  it('aralıklar: V 10-30 m/s adım 1, R 35-200 mm adım 5; 714 durum; varsayılan V 25, R 100', () => {
    expect(walljetSim.key).toBe('walljet');
    expect(walljetSim.range('v', {})).toEqual({ min: 10, max: 30, step: 1 });
    expect(walljetSim.range('r', {})).toEqual({ min: 35, max: 200, step: 5 });
    expect(SPEEDS).toHaveLength(21);
    expect(RADII).toHaveLength(34);
    expect(SPEEDS.length * RADII.length).toBe(714);
    expect(walljetSim.defaults()).toEqual({ v: 25, r: 100 });
    expect(walljetSim.validity).toBeUndefined();
    expect(() => walljetSim.range('t', {})).toThrow();
  });

  it('aralık ince jet sınırında kesilir: her durumda t/R ≤ 0,143; fark ve kuvvet sonlu ve pozitif', () => {
    let worst = 0;
    for (const v of SPEEDS)
      for (const r of RADII) {
        const q = walljetSim.solve({ v, r });
        worst = Math.max(worst, q.thinRatio as number);
        expect(Number.isFinite(q.deltaP as number) && (q.deltaP as number) > 0).toBe(true);
        expect(Number.isFinite(q.force as number) && (q.force as number) > 0).toBe(true);
      }
    expect(worst).toBeCloseTo(5 / 35, 12);
    expect(worst).toBeLessThanOrEqual(0.143);
  });

  it('normalize aralığa sıkıştırır ve bozuk değeri önceki değerle onarır; solve sıkıştırmaz', () => {
    expect(walljetSim.normalize({ v: 99, r: 1 })).toEqual({ v: 30, r: 35 });
    expect(walljetSim.normalize({ v: Number.NaN }, { v: 12, r: 80 })).toEqual({ v: 12, r: 80 });
    expect(walljetSim.solve({ v: 40, r: 100 }).v).toBe(40);
    expect(() => walljetSim.solve({ v: '25' as unknown as number })).toThrow(TypeError);
  });
});
