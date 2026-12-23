import { describe, expect, it } from 'vitest';
import { brakeOver, gripForce, kineticEnergy, stoppingDistance, type Approach } from '@/lib/physics/workenergy';
import type { SimParams } from '@/lib/sim/types';
import { MASS, WORK_RANGES, parseWorkParams, workenergySim } from '@/lib/sim/workenergy.sim';

const approach = (kmh: number, mu: number, mass = MASS): Approach => ({ mass, speed: kmh / 3.6, force: gripForce(mu, mass) });
const values = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const MUS = values(WORK_RANGES.mu);
const SPEEDS = values(WORK_RANGES.v);

/** İkinci yol: Newton'un ikinci yasası küçük zaman adımlarıyla. Enerji hiç kullanılmaz. */
function drive({ mass, speed, force }: Approach, until: { x?: number; t?: number }): { x: number; v: number; t: number } {
  const dt = 1e-5;
  const a = -force / mass;
  let [x, v, t] = [0, speed, 0];
  while (v + a * dt > 0 && x < (until.x ?? Infinity) && t < (until.t ?? Infinity)) {
    x += v * dt + (a * dt * dt) / 2;
    v += a * dt;
    t += dt;
  }
  return { x, v: v + a * dt > 0 ? v : 0, t };
}

describe('iş-enerji modeli', () => {
  it('taban değerler elle: μ = 0,80 ve 1200 kg iken 9,42 kN; 50, 70 ve 90 km/h', () => {
    expect(gripForce(0.8, 1200)).toBeCloseTo(9417.6, 6);
    const rows = [50, 70, 90].map((kmh) => [kineticEnergy(1200, kmh / 3.6) / 1000, stoppingDistance(approach(kmh, 0.8))]);
    expect(rows.map(([energy]) => energy!.toFixed(1))).toEqual(['115.7', '226.9', '375.0']);
    expect(rows.map(([, stop]) => stop!.toFixed(2))).toEqual(['12.29', '24.09', '39.82']);
    expect(stoppingDistance(approach(90, 0.4))).toBeCloseTo(625 / (2 * 0.4 * 9.81), 9);
    expect(stoppingDistance(approach(90, 0.4))).toBeLessThan(WORK_RANGES.x.max);
  });

  it('yolla hesaplanan sürat, zamanla ilerletilen hareketinkiyle aynıdır; durma yolu da', () => {
    for (const [kmh, mu, x] of [[50, 0.8, 5], [70, 0.8, 12.3], [70, 0.4, 30], [90, 0.55, 45], [30, 0.9, 2]] as const) {
      const car = approach(kmh, mu);
      expect(brakeOver(car, x).speed, `${kmh} ${mu} ${x}`).toBeCloseTo(drive(car, { x }).v, 2);
      expect(stoppingDistance(car)).toBeCloseTo(drive(car, {}).x, 2);
    }
  });

  it('enerji bütçesi: baştaki enerji = kalan + frenin aldığı; her metrede aynı miktar gider', () => {
    for (const mu of MUS) {
      for (const kmh of [30, 50, 70, 90]) {
        const car = approach(kmh, mu);
        const start = kineticEnergy(car.mass, car.speed);
        for (let x = 0; x <= 80; x += 2.5) {
          const now = brakeOver(car, x);
          expect(now.energy - now.work).toBeCloseTo(start, 6);
          expect(kineticEnergy(car.mass, now.speed)).toBeCloseTo(now.energy, 6);
          expect(now.work).toBeLessThanOrEqual(0);
          const next = brakeOver(car, x + 1);
          if (!next.stopped) expect(now.energy - next.energy).toBeCloseTo(car.force, 6);
        }
      }
    }
  });

  it('duran araba yerinde kalır: sürat ve enerji sıfırdır, yol durma yolunu geçmez', () => {
    const car = approach(50, 0.8);
    const stop = stoppingDistance(car);
    for (const x of [stop, stop + 0.01, 40, 80]) {
      expect(brakeOver(car, x)).toEqual({ travelled: stop, work: -car.force * stop, energy: 0, speed: 0, stopped: true });
    }
    expect(brakeOver(car, stop - 0.01).stopped).toBe(false);
    expect(brakeOver(car, 0)).toMatchObject({ travelled: 0, energy: kineticEnergy(car.mass, car.speed), stopped: false });
  });

  it('kütle sadeleşir: tutunma sınırında sürat ve durma yolu kütleden bağımsızdır; enerji değildir', () => {
    for (const mass of [800, 1200, 40_000]) {
      const car = approach(70, 0.8, mass);
      expect(stoppingDistance(car)).toBeCloseTo(24.0878, 3);
      expect(brakeOver(car, 12.3).speed * 3.6).toBeCloseTo(48.969, 3);
    }
    expect(kineticEnergy(2400, 10)).toBe(2 * kineticEnergy(1200, 10));
  });

  it('sürat iki katına çıkınca durma yolu dört katına çıkar; yolun yarısında süratin 1/√2\'si, dörtte üçünde yarısı kalır', () => {
    for (const mu of MUS) {
      const [slow, fast] = [approach(40, mu), approach(80, mu)];
      expect(stoppingDistance(fast) / stoppingDistance(slow)).toBeCloseTo(4, 12);
      const stop = stoppingDistance(fast);
      expect(brakeOver(fast, stop / 2).speed / fast.speed).toBeCloseTo(Math.SQRT1_2, 12);
      expect(brakeOver(fast, 0.75 * stop).speed / fast.speed).toBeCloseTo(0.5, 12);
    }
  });

  it('aynı an ile aynı nokta ayrı şeylerdir: 50 durduğu anda 70 ile gelen 20 km/h ile gider, ama engeli 9,8 m geçmiştir', () => {
    const [slow, fast] = [approach(50, 0.8), approach(70, 0.8)];
    const { t, x: obstacle } = drive(slow, {});
    const then = drive(fast, { t });
    expect(then.v * 3.6).toBeCloseTo(20, 2);
    expect(then.x).toBeCloseTo(22.12, 2);
    expect(then.x - obstacle).toBeCloseTo(9.83, 2);
  });
});

describe('iş-enerji simülasyonu', () => {
  it('gösteri sonu: üstteki durdu, alttaki aynı noktadan 49 km/h ile geçer; fren ikisinden de aynı enerjiyi aldı', () => {
    const q = workenergySim.solve({ x: 12.3, v: 70, mu: 0.8 });
    expect(q).toMatchObject({ reference: 50, stoppedUpper: true, stoppedLower: false, reaches: true, passed: true, speedUpper: 0, energyUpper: 0 });
    expect(q.speedLower).toBeCloseTo(48.97, 2);
    expect(q.energyLower).toBeCloseTo(226.85 - 9.4176 * 12.3, 1);
    expect(q.force).toBeCloseTo(9.4176, 9);
    expect(q.perMetre).toBe(q.force);
    expect(Math.abs((q.workUpper as number) - (q.workLower as number))).toBeLessThan(0.1);
  });

  it('engeldeki sürat √(v₁² − 50²)\'dir: hiçbir μ onu değiştirmez; 50 ve altında araba engele varmaz', () => {
    const hand: Record<number, number> = { 60: 33.2, 70: 49, 90: 74.8 };
    for (const v of SPEEDS) {
      const seen = MUS.map((mu) => workenergySim.solve({ x: 0, v, mu }));
      const expected = v > 50 ? Math.sqrt(v * v - 2500) : 0;
      for (const q of seen) {
        expect(q.impact, `${v}`).toBeCloseTo(expected, 9);
        expect(q.reaches, `${v}`).toBe(v > 50);
      }
      if (hand[v]) expect(seen[0]!.impact).toBeCloseTo(hand[v], 1);
    }
  });

  it('durma yollarının oranı süratlerin oranının karesidir, μ girmez', () => {
    for (const v of SPEEDS) for (const mu of MUS) expect(workenergySim.solve({ v, mu }).ratio).toBeCloseTo((v / 50) ** 2, 9);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve anlamsız değerde hata verir', () => {
    expect(workenergySim.normalize({ x: 95, v: 12, mu: 0.61 })).toEqual({ x: 80, v: 30, mu: 0.6 });
    expect(workenergySim.normalize({ x: 12.34, v: 70.4, mu: 0.83 })).toEqual({ x: 12.3, v: 70, mu: 0.85 });
    expect(workenergySim.normalize({ x: 'y', v: 55 }, { x: 20, v: 80, mu: 0.4 })).toEqual({ x: 20, v: 55, mu: 0.4 });
    expect(parseWorkParams({ v: 130 }).v).toBe(130);
    for (const bad of [{ x: -1 }, { v: 0 }, { mu: 0 }, { v: 'a' }, { x: Infinity }] as SimParams[]) expect(() => workenergySim.solve(bad)).toThrow(TypeError);
  });
});
