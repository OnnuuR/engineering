import { describe, expect, it } from 'vitest';
import { liftCoefficient as idealLift } from '@/lib/physics/airfoil';
import {
  AIR_DENSITY, CHORD, CRITICAL_ANGLE, TUFTS, WEIGHT, carryingSpeed, dynamicPressure, isRaised, kirchhoffLift, liftCoefficient, liftPerSpan, raisedTufts, separationPoint,
} from '@/lib/physics/stall';
import { formatById } from '@/lib/sim/display';
import { parseStallParams, stallSim } from '@/lib/sim/stall.sim';
import type { SimParams } from '@/lib/sim/types';

const ANGLES = Array.from({ length: 21 }, (_, alpha) => alpha);
const SPEEDS = Array.from({ length: 21 }, (_, i) => 30 + i);
const plain = (text: string) => text.replace(/\s/g, ' ');
const solve = (alpha: number, v = 38) => stallSim.solve({ alpha, v });
const say = (alpha: number, v: number, id: string) => plain(formatById(stallSim, solve(alpha, v), id));

describe('perdövites: ayrılma noktası ve taşıma katsayısı', () => {
  it('ayrılma noktası elle hesapla aynıdır; iki kol kritik açıda 0,70\'te buluşur', () => {
    // 12°: 1 − 0,3/e; 18°: 0,04 + 0,66·e^(−3/2,3) = 0,04 + 0,66 · 0,27135
    expect(separationPoint(12)).toBeCloseTo(1 - 0.3 / Math.E, 12);
    expect(separationPoint(18)).toBeCloseTo(0.2191, 4);
    expect([separationPoint(15), separationPoint(15 + 1e-9)]).toEqual([expect.closeTo(0.7, 12), expect.closeTo(0.7, 8)]);
    expect([0, 10, 20].map((alpha) => separationPoint(alpha).toFixed(3))).toEqual(['0.998', '0.943', '0.115']);
  });

  it('açı büyüdükçe ayrılma noktası hep buruna yürür ve iplikler kuyruktan başlayarak ayaklanır', () => {
    for (const alpha of ANGLES.slice(1)) {
      expect(separationPoint(alpha), String(alpha)).toBeLessThan(separationPoint(alpha - 1));
      expect(raisedTufts(alpha), String(alpha)).toBeGreaterThanOrEqual(raisedTufts(alpha - 1));
      // Ayaktakiler hep arka arkayadır: önde yatan, arkada kalkan.
      const up = TUFTS.map((tuft) => isRaised(tuft, alpha));
      expect(up, String(alpha)).toEqual([...up].sort((a, b) => Number(a) - Number(b)));
    }
    expect(TUFTS.map((tuft) => Math.round(100 * tuft))).toEqual([5, 15, 25, 35, 45, 55, 65, 75, 85, 95]);
    expect(ANGLES.map(raisedTufts)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 5, 7, 8, 8, 9]);
  });

  it('taşıma katsayısı: elle hesaplanmış değerler', () => {
    // 15°: 2π · 0,261799 · ((1 + √0,7)/2)² = 1,644934 · 0,843330
    expect(liftCoefficient(15)).toBeCloseTo(1.3872, 4);
    // 12°: 2π · 0,209440 · ((1 + 0,943208)/2)² = 1,315947 · 0,944015
    expect(liftCoefficient(12)).toBeCloseTo(1.2423, 4);
    expect([4, 6, 10, 14, 16, 18, 20].map((alpha) => liftCoefficient(alpha).toFixed(3))).toEqual(['0.437', '0.653', '1.065', '1.365', '1.243', '1.064', '0.983']);
  });

  it('taşıma katsayısı kritik açıya dek artar, ötesinde hep azalır; en büyüğü sürekli eğride de 15°\'dedir', () => {
    for (const alpha of ANGLES.slice(1)) expect(Math.sign(liftCoefficient(alpha) - liftCoefficient(alpha - 1)), String(alpha)).toBe(alpha <= 15 ? 1 : -1);
    const fine = Array.from({ length: 20_001 }, (_, i) => i / 1000);
    const peak = fine.reduce((best, alpha) => (liftCoefficient(alpha) > liftCoefficient(best) ? alpha : best), 0);
    expect([peak, CRITICAL_ANGLE]).toEqual([15, 15]);
  });

  it('ikinci yol: Kirchhoff bağıntısının iki ucu bilinen iki sonuçtur, küçük açıda ideal kanada yaklaşır', () => {
    const slope = (separation: number) => kirchhoffLift(0.01, separation) / ((0.01 * Math.PI) / 180);
    // Yapışık akış: ince kanat, eğim 2π. Burunda kopan akış: Kirchhoff-Rayleigh levhası 2π·sinα/(4 + π·sinα), küçük açıda eğim π/2.
    expect(slope(1)).toBeCloseTo(2 * Math.PI, 9);
    const a = 1e-5;
    expect(slope(0)).toBeCloseTo((2 * Math.PI * Math.sin(a)) / (4 + Math.PI * Math.sin(a)) / a, 4);
    // Kanat sayfasının ideal kanadı kalınlığı da sayar: 4°'de 0,478; bu model yaklaşık %9 az verir.
    expect(idealLift('symmetric', 4)).toBeCloseTo(0.478, 3);
    expect(Math.round(100 * (1 - liftCoefficient(4) / idealLift('symmetric', 4)))).toBe(9);
    for (const alpha of [1, 2, 3, 4, 5]) expect(liftCoefficient(alpha) / ((2 * Math.PI * alpha * Math.PI) / 180)).toBeGreaterThan(0.99);
  });
});

describe('perdövites: taşıma, ağırlık ve hız', () => {
  it('taşıma ½ρV²·c·c_l\'dir: aynı açıda hızın karesiyle büyür', () => {
    expect([AIR_DENSITY, CHORD, WEIGHT]).toEqual([1.2, 1, 1000]);
    // Elle: 0,5 · 1,2 · 38² = 866,4 Pa; 866,4 · 1,0636 = 921 N/m
    expect(dynamicPressure(38)).toBeCloseTo(866.4, 9);
    expect(liftPerSpan(18, 38)).toBeCloseTo(921.5, 1);
    for (const alpha of [3, 12, 18]) expect(liftPerSpan(alpha, 48) / liftPerSpan(alpha, 32)).toBeCloseTo(2.25, 12);
    expect(liftPerSpan(15, 50)).toBeCloseTo(2080.8, 1);
  });

  it('perdövites hızı, ağırlığı herhangi bir açıyla taşıyan en küçük hızdır', () => {
    // İkinci yol: her hızda bütün açılar denenir, taşıyan ilk hız ikiye bölmeyle bulunur.
    const carries = (v: number) => Array.from({ length: 2001 }, (_, i) => i / 100).some((alpha) => liftPerSpan(alpha, v) >= WEIGHT);
    let [low, high] = [20, 50];
    for (let i = 0; i < 40; i++) {
      const middle = (low + high) / 2;
      if (carries(middle)) high = middle;
      else low = middle;
    }
    expect(carryingSpeed(CRITICAL_ANGLE)).toBeCloseTo(high, 6);
    // Elle: √(2 · 1000/(1,2 · 1 · 1,3872)) = 34,66 m/s; taşıma iki katına çıkınca √2 katı
    expect(carryingSpeed(CRITICAL_ANGLE)).toBeCloseTo(34.66, 2);
    expect(Math.sqrt((2 * 2 * WEIGHT) / (AIR_DENSITY * CHORD * liftCoefficient(15)))).toBeCloseTo(49.02, 2);
    for (const alpha of ANGLES.slice(1)) {
      expect(liftPerSpan(alpha, carryingSpeed(alpha))).toBeCloseTo(WEIGHT, 6);
      if (alpha !== 15) expect(carryingSpeed(alpha)).toBeGreaterThan(carryingSpeed(15));
    }
  });
});

describe('perdövites: simülasyon tanımı', () => {
  it('hazır durumların okumaları', () => {
    const of = (alpha: number, v: number) => ['lift', 'cl', 'xa', 'tufts', 'carry'].map((id) => say(alpha, v, id));
    expect(of(18, 38)).toEqual(['921 N/m', '1,06', '0,22', '8', '39,6 m/s']);
    expect(of(12, 38)).toEqual(['1076 N/m', '1,24', '0,89', '1', '36,6 m/s']);
    expect(of(15, 38)).toEqual(['1202 N/m', '1,39', '0,70', '3', '34,7 m/s']);
    expect(of(7, 50)).toEqual(['1139 N/m', '0,76', '0,98', '0', '46,8 m/s']);
    expect([say(12, 38, 'q'), say(12, 38, 'weight'), say(12, 38, 'stallSpeed'), say(20, 50, 'q')]).toEqual(['866 Pa', '1000 N/m', '34,7 m/s', '1,5 kPa']);
  });

  it('hız yalnızca taşımayı değiştirir: ayrılma, katsayı ve perdövites her hızda aynıdır', () => {
    for (const alpha of ANGLES)
      for (const v of SPEEDS) {
        const { lift, q, v: _v, ...rest } = solve(alpha, v);
        const { lift: _lift, q: _q, v: _own, ...same } = solve(alpha, 38);
        expect(rest).toEqual(same);
        expect(lift).toBeCloseTo((q as number) * (rest.cl as number), 9);
        expect(rest.stalled).toBe(alpha > 15);
      }
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve kırpmaz', () => {
    expect(stallSim.normalize({ alpha: 27, v: 12 })).toEqual({ alpha: 20, v: 30 });
    expect(stallSim.normalize({ alpha: 11.6, v: 38.4 })).toEqual({ alpha: 12, v: 38 });
    expect(stallSim.normalize({ alpha: Number.NaN }, { alpha: 7, v: 50 })).toEqual({ alpha: 7, v: 50 });
    expect(stallSim.normalize({})).toEqual({ alpha: 18, v: 38 });
    expect(solve(10, 60).v).toBe(60);
    expect(parseStallParams({})).toEqual({ alpha: 18, v: 38 });
    for (const bad of [{ alpha: -1 }, { alpha: 'dik' }, { v: 0 }, { v: Infinity }] as SimParams[]) expect(() => stallSim.solve(bad)).toThrow(/geçersiz/);
    expect(() => stallSim.range('x', {})).toThrow(/sayısal bir parametre değil/);
    // Açı sözle okunur; 0°'de taşıyan hız yoktur.
    const alpha = stallSim.params.find(({ id }) => id === 'alpha')!;
    expect(alpha.kind === 'number' && alpha.valueText!(12)).toBe('burun 12° yukarı');
    expect(solve(0).carry).toBe(Infinity);
  });
});
